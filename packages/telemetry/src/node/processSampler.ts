import { monitorEventLoopDelay } from 'node:perf_hooks';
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
  /** 함께 남길 것. Electron에서는 `app.getAppMetrics()`로 화면과 GPU 프로세스를 더한다 */
  more?: () => readonly Reading[] | Promise<readonly Reading[]>;
}

const MB = 1024 * 1024;

/** 이 프로세스의 CPU, 메모리, 멈칫한 시간을 정한 간격으로 남긴다. 돌려준 함수로 그친다 */
export function sampleProcess(telemetry: Pick<Telemetry, 'metric' | 'log'>, { everyMs = 10_000, more }: ProcessSamplerOptions = {}): () => void {
  const delay = monitorEventLoopDelay({ resolution: 20 });
  delay.enable();
  let cpu = process.cpuUsage();
  let at = performance.now();
  let hasWarned = false;

  const sample = async () => {
    const [used, now] = [process.cpuUsage(cpu), performance.now()];
    const { rss, heapUsed } = process.memoryUsage();
    telemetry.metric('process.cpu', ((used.user + used.system) / 1000 / (now - at)) * 100, '%');
    telemetry.metric('process.memory', rss / MB, 'MB');
    telemetry.metric('process.heap', heapUsed / MB, 'MB');
    telemetry.metric('process.loop_delay_max', delay.max / 1e6, 'ms');
    delay.reset();
    [cpu, at] = [process.cpuUsage(), now];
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
  };
}
