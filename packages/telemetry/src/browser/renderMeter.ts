import { percentile } from '../core/stats';
import type { Telemetry } from '../core/telemetry';

export interface RenderMeterOptions {
  /** 이 시간(ms)을 넘는 React 커밋은 즉시 메트릭으로 남긴다. 기본 16ms */
  slowCommitMs?: number;
  /** 컴포넌트별 커밋 빈도·p95 보고 주기(ms). 기본 5000ms */
  reportEveryMs?: number;
}

export interface ComponentRenderStat {
  id: string;
  commits: number;
  p95Ms: number;
  maxMs: number;
  totalMs: number;
}

export interface RenderMeter {
  /** React <Profiler id="..." onRender={meter.onRender}>에 그대로 넘긴다 */
  onRender(id: string, phase: 'mount' | 'update' | 'nested-update', actualDuration: number, baseDuration: number): void;
  /** Observable·Decoration·Anchor 재계산 등 고빈도 폭주 지점을 잰다 */
  recordBurst(name: string, durationMs: number, attributes?: Readonly<Record<string, unknown>>): void;
  /** 인앱 Perf HUD용 최근 창 상위 느린 영역 요약 */
  topRegions(limit?: number): ComponentRenderStat[];
  dispose(): void;
}

interface RegionBucket {
  commits: number;
  durations: number[];
  maxMs: number;
  totalMs: number;
}

/** React 커밋 폭주와 고빈도 상태 전파(Observable/DOM 측정)를 창 단위로 집계한다 */
export function createRenderMeter(
  telemetry: Pick<Telemetry, 'metric'>,
  { slowCommitMs = 16, reportEveryMs = 5000 }: RenderMeterOptions = {},
): RenderMeter {
  const regions = new Map<string, RegionBucket>();
  const bursts = new Map<string, { count: number; maxMs: number; totalMs: number; attrs: Record<string, unknown> }>();
  let lastSnapshot: ComponentRenderStat[] = [];

  const computeStats = (): ComponentRenderStat[] =>
    [...regions.entries()]
      .map(([id, b]) => ({
        id,
        commits: b.commits,
        p95Ms: Number(percentile(b.durations, 0.95).toFixed(2)),
        maxMs: Number(b.maxMs.toFixed(2)),
        totalMs: Number(b.totalMs.toFixed(2)),
      }))
      .sort((a, b) => b.totalMs - a.totalMs);

  const flush = () => {
    const stats = computeStats();
    if (stats.length > 0) lastSnapshot = stats;
    for (const stat of stats) {
      telemetry.metric('render.commits', stat.commits, 'count', { id: stat.id, p95_ms: stat.p95Ms, max_ms: stat.maxMs, total_ms: stat.totalMs });
      if (stat.p95Ms >= 4 || stat.maxMs >= slowCommitMs) {
        telemetry.metric('render.commit_ms', stat.p95Ms, 'ms', { id: stat.id, commits: stat.commits, max_ms: stat.maxMs });
      }
    }
    regions.clear();

    for (const [name, b] of bursts.entries()) {
      telemetry.metric(name, Number(b.maxMs.toFixed(2)), 'ms', { ...b.attrs, count: b.count, total_ms: Number(b.totalMs.toFixed(2)) });
    }
    bursts.clear();
  };

  const timer = setInterval(flush, reportEveryMs);

  return {
    onRender(id, phase, actualDuration, baseDuration) {
      let bucket = regions.get(id);
      if (!bucket) {
        bucket = { commits: 0, durations: [], maxMs: 0, totalMs: 0 };
        regions.set(id, bucket);
      }
      bucket.commits += 1;
      bucket.totalMs += actualDuration;
      if (actualDuration > bucket.maxMs) bucket.maxMs = actualDuration;
      if (bucket.durations.length < 256) bucket.durations.push(actualDuration);
      if (actualDuration >= slowCommitMs) {
        telemetry.metric('render.commit_ms', Number(actualDuration.toFixed(2)), 'ms', {
          id,
          phase,
          base_ms: Number(baseDuration.toFixed(2)),
        });
      }
    },
    recordBurst(name, durationMs, attributes = {}) {
      let bucket = bursts.get(name);
      if (!bucket) {
        bucket = { count: 0, maxMs: 0, totalMs: 0, attrs: { ...attributes } };
        bursts.set(name, bucket);
      }
      bucket.count += 1;
      bucket.totalMs += durationMs;
      if (durationMs > bucket.maxMs) bucket.maxMs = durationMs;
      bucket.attrs = { ...attributes };
    },
    topRegions(limit = 6) {
      const current = computeStats();
      return (current.length > 0 ? current : lastSnapshot).slice(0, limit);
    },
    dispose() {
      clearInterval(timer);
      flush();
    },
  };
}
