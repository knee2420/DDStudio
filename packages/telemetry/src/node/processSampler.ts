import { constants, monitorEventLoopDelay, PerformanceObserver } from 'node:perf_hooks';
import type { Telemetry } from '../core/telemetry';

export interface Reading {
  name: string;
  value: number;
  unit?: string;
  attributes?: Record<string, unknown>;
}

export interface ProcessSamplerOptions {
  /** 기본 10초 */
  everyMs?: number;
  /** 이 프로세스의 이름. `more`로 더하는 다른 프로세스와 가른다. 예: { process_type: 'Browser' } */
  attributes?: Record<string, unknown>;
  /** 함께 남길 것. Electron에서는 `app.getAppMetrics()`로 화면과 GPU 프로세스를 더한다 */
  more?: () => readonly Reading[] | Promise<readonly Reading[]>;
}

const MB = 1024 * 1024;

/** 이만큼 멈춘 동안 CPU를 거의 쓰지 않았으면 일한 것이 아니라 컴퓨터가 잠든 것이다 */
const ASLEEP_MS = 30_000;
const ASLEEP_CPU = 0.01;
export const isAsleep = (delayMs: number, usedMs: number): boolean => delayMs >= ASLEEP_MS && usedMs < delayMs * ASLEEP_CPU;

/** 이 프로세스의 CPU, 메모리, GC, 이벤트 루프 지연을 정한 간격으로 남긴다. 돌려준 함수로 그친다 */
export function sampleProcess(telemetry: Pick<Telemetry, 'metric' | 'log'>, { everyMs = 10_000, attributes: own = {}, more }: ProcessSamplerOptions = {}): () => void {
  const delay = monitorEventLoopDelay({ resolution: 20 });
  delay.enable();
  let cpu = process.cpuUsage();
  let at = performance.now();
  let hasWarned = false;
  let gcMs = 0;
  let gcCount = 0;
  let majorGcCount = 0;

  let gcObserver: PerformanceObserver | null = null;
  try {
    gcObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        gcMs += entry.duration;
        gcCount += 1;
        const kind = (entry as { detail?: { kind?: number } }).detail?.kind;
        if (kind === constants.NODE_PERFORMANCE_GC_MAJOR) majorGcCount += 1;
      }
    });
    gcObserver.observe({ entryTypes: ['gc'] });
  } catch {
    gcObserver = null;
  }

  const sample = async () => {
    const [total, now] = [process.cpuUsage(), performance.now()];
    const usedMs = (total.user - cpu.user + total.system - cpu.system) / 1000;
    const elapsed = Math.max(1, now - at);
    // 지난번부터 지금까지의 값이다
    const place = { at: Date.now() - elapsed, durationMs: elapsed };
    const { rss, heapUsed, external, arrayBuffers } = process.memoryUsage();
    const p95Delay = Number((delay.percentile(95) / 1e6).toFixed(2));
    const maxDelay = Number((delay.max / 1e6).toFixed(2));
    const wasAsleep = isAsleep(maxDelay, usedMs);
    if (!wasAsleep) telemetry.metric('process.cpu', Number(((usedMs / elapsed) * 100).toFixed(2)), '%', own, place);
    telemetry.metric('process.memory', Number((rss / MB).toFixed(1)), 'MB', own);
    telemetry.metric('process.heap', Number((heapUsed / MB).toFixed(1)), 'MB', {
      external_mb: Number((external / MB).toFixed(1)),
      array_buffers_mb: Number((arrayBuffers / MB).toFixed(1)),
    });
    if (wasAsleep) telemetry.metric('process.asleep_ms', maxDelay, 'ms', own, place);
    else telemetry.metric('process.loop_delay_max', maxDelay, 'ms', { p95_ms: p95Delay }, place);
    if (gcCount > 0) {
      telemetry.metric('process.gc_ms', Number(gcMs.toFixed(2)), 'ms', { count: gcCount, major_count: majorGcCount }, place);
      gcMs = 0;
      gcCount = 0;
      majorGcCount = 0;
    }
    delay.reset();
    [cpu, at] = [total, now];
    try {
      for (const { name, value, unit, attributes } of (await more?.()) ?? []) telemetry.metric(name, value, unit, attributes);
    } catch (error) {
      if (!hasWarned) telemetry.log.warn('상태를 읽지 못했습니다', { reason: String(error) });
      hasWarned = true;
    }
  };
  const timer = setInterval(() => void sample(), everyMs);
  timer.unref();
  return () => {
    clearInterval(timer);
    delay.disable();
    gcObserver?.disconnect();
  };
}
