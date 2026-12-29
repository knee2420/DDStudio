import type { Telemetry } from './telemetry';
import { percentile } from './stats';

export interface MetricAggregatorOptions {
  /** 집계 창(ms). 기본 2000ms */
  windowMs?: number;
  /** 창당 보관할 최대 샘플 수 (메모리 상한). 기본 512 */
  maxSamplesPerKey?: number;
}

interface SampleBucket {
  name: string;
  unit: string;
  attributes: Record<string, unknown>;
  values: number[];
  sum: number;
  count: number;
  max: number;
}

interface CounterBucket {
  name: string;
  unit: string;
  attributes: Record<string, unknown>;
  sum: number;
}

export interface MetricAggregator {
  /** 고빈도 측정값(예: 커밋 시간, 쿼리 시간)을 창 단위로 모아 p50/p95/max로 내보낸다 */
  observe(name: string, value: number, unit?: string, attributes?: Readonly<Record<string, unknown>>): void;
  /** 고빈도 횟수(예: IPC 요청 수, 알림 수)를 창 단위로 합산해 내보낸다 */
  count(name: string, delta?: number, unit?: string, attributes?: Readonly<Record<string, unknown>>): void;
  /** 현재까지 쌓인 창을 즉시 내보낸다 */
  flush(): void;
  /** 타이머 정리 및 마지막 창 플러시 */
  dispose(): void;
}

const bucketKey = (name: string, attributes?: Readonly<Record<string, unknown>>): string => {
  if (!attributes) return name;
  const keys = Object.keys(attributes).sort();
  if (keys.length === 0) return name;
  return `${name}|${keys.map((k) => `${k}=${String(attributes[k])}`).join('&')}`;
};

/** 초고빈도 메트릭·카운터를 시간 창(windowMs) 단위로 압축해 telemetry 자기부하를 차단한다 */
export function createMetricAggregator(
  telemetry: Pick<Telemetry, 'metric'>,
  { windowMs = 2000, maxSamplesPerKey = 512 }: MetricAggregatorOptions = {},
): MetricAggregator {
  const samples = new Map<string, SampleBucket>();
  const counters = new Map<string, CounterBucket>();

  const flush = () => {
    for (const bucket of samples.values()) {
      const p50 = percentile(bucket.values, 0.5);
      const p95 = percentile(bucket.values, 0.95);
      telemetry.metric(bucket.name, p95, bucket.unit, {
        ...bucket.attributes,
        count: bucket.count,
        p50_ms: Number(p50.toFixed(2)),
        p95_ms: Number(p95.toFixed(2)),
        max_ms: Number(bucket.max.toFixed(2)),
        sum: Number(bucket.sum.toFixed(2)),
      });
    }
    samples.clear();

    for (const bucket of counters.values()) {
      telemetry.metric(bucket.name, bucket.sum, bucket.unit, bucket.attributes);
    }
    counters.clear();
  };

  const timer = setInterval(flush, windowMs);
  (timer as { unref?: () => void }).unref?.();

  return {
    observe(name, value, unit = 'ms', attributes = {}) {
      if (!Number.isFinite(value)) return;
      const key = bucketKey(name, attributes);
      let bucket = samples.get(key);
      if (!bucket) {
        bucket = { name, unit, attributes: { ...attributes }, values: [], sum: 0, count: 0, max: -Infinity };
        samples.set(key, bucket);
      }
      bucket.count += 1;
      bucket.sum += value;
      if (value > bucket.max) bucket.max = value;
      if (bucket.values.length < maxSamplesPerKey) {
        bucket.values.push(value);
      } else {
        // 저수지 샘플링으로 메모리 상한 유지
        const slot = Math.floor(Math.random() * bucket.count);
        if (slot < maxSamplesPerKey) bucket.values[slot] = value;
      }
    },
    count(name, delta = 1, unit = 'count', attributes = {}) {
      if (!Number.isFinite(delta) || delta === 0) return;
      const key = bucketKey(name, attributes);
      let bucket = counters.get(key);
      if (!bucket) {
        bucket = { name, unit, attributes: { ...attributes }, sum: 0 };
        counters.set(key, bucket);
      }
      bucket.sum += delta;
    },
    flush,
    dispose() {
      clearInterval(timer);
      flush();
    },
  };
}
