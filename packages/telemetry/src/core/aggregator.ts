import type { Telemetry } from './telemetry';
import { percentile } from './stats';

type Given = Readonly<Record<string, unknown>>;

export interface ObserveOptions {
  /** 기본 ms */
  unit?: string;
  /** 이 값이 다르면 따로 모은다. 종류가 적은 것만 넣는다 */
  by?: Given;
  /** 가장 나빴던 한 번의 사정. 모으는 데는 쓰지 않으므로 매번 달라도 된다 */
  about?: Given;
}

export interface AggregatorOptions {
  /** 이만큼씩 모은다. 기본 2000 */
  windowMs?: number;
  /** 모으는 동안 들고 있을 값의 개수. 넘으면 고르게 골라 남긴다. 기본 512 */
  maxSamples?: number;
}

interface Samples {
  name: string;
  unit: string;
  by: Given;
  about: Given;
  values: number[];
  count: number;
  sum: number;
  max: number;
  at: number;
}

/** 자주 일어나는 일을 모아 가끔 한 줄로 남긴다. 아무 일도 없으면 타이머도 없다 */
export interface Aggregator {
  observe(name: string, value: number, options?: ObserveOptions): void;
  count(name: string, delta?: number, by?: Given): void;
  /** 모으던 것을 지금 남긴다 */
  flush(): void;
  dispose(): void;
}

const keyOf = (name: string, by: Given) => `${name}|${Object.keys(by).sort().map((key) => `${key}=${String(by[key])}`).join('&')}`;
const short = (value: number) => Number(value.toFixed(2));

export function createAggregator(telemetry: Pick<Telemetry, 'metric'>, { windowMs = 2000, maxSamples = 512 }: AggregatorOptions = {}): Aggregator {
  const samples = new Map<string, Samples>();
  const counts = new Map<string, { name: string; by: Given; sum: number; at: number }>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const now = Date.now();
    for (const { name, unit, by, about, values, count, sum, max, at } of samples.values()) {
      const [p50, p95] = [percentile(values, 0.5), percentile(values, 0.95)].map(short) as [number, number];
      telemetry.metric(name, p95, unit, { ...about, ...by }, { at, durationMs: now - at, window: { count, sum: short(sum), p50, p95, max: short(max) } });
    }
    for (const { name, by, sum, at } of counts.values()) telemetry.metric(name, sum, 'count', by, { at, durationMs: now - at });
    samples.clear();
    counts.clear();
  };
  const schedule = () => {
    if (timer !== undefined) return;
    timer = setTimeout(flush, windowMs);
    // Node에서는 이것 때문에 프로세스가 끝나지 못하면 안 된다
    (timer as { unref?: () => void }).unref?.();
  };

  return {
    observe(name, value, { unit = 'ms', by = {}, about = {} } = {}) {
      if (!Number.isFinite(value)) return;
      const key = keyOf(name, by);
      let own = samples.get(key);
      if (!own) samples.set(key, (own = { name, unit, by, about, values: [], count: 0, sum: 0, max: -Infinity, at: Date.now() }));
      own.count += 1;
      own.sum += value;
      if (value > own.max) [own.max, own.about] = [value, about];
      if (own.values.length < maxSamples) own.values.push(value);
      else {
        // 먼저 온 것만 남으면 치우친다. 온 것마다 남을 확률이 같게 한다
        const slot = Math.floor(Math.random() * own.count);
        if (slot < maxSamples) own.values[slot] = value;
      }
      schedule();
    },
    count(name, delta = 1, by = {}) {
      if (!Number.isFinite(delta) || delta === 0) return;
      const key = keyOf(name, by);
      const own = counts.get(key);
      if (own) own.sum += delta;
      else counts.set(key, { name, by, sum: delta, at: Date.now() });
      schedule();
    },
    flush,
    dispose: flush,
  };
}
