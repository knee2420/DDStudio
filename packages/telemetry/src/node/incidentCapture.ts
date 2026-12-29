import type { FlightRecorder } from '../core/flightRecorder';
import type { IncidentInput } from '../core/telemetry';
import type { CaptureStore } from './captureStore';

export interface IncidentCaptureOptions {
  recorder: Pick<FlightRecorder, 'snapshot'>;
  captures: Pick<CaptureStore, 'saveBundle'>;
  /** 저절로 남기는 가장 짧은 간격. 기본 1분 */
  everyMs?: number;
  /** 바로 쓰면 바쁜 때를 더 바쁘게 하고, 뒤이은 일도 빠진다. 기본 2초 뒤 */
  afterMs?: number;
  onError?: (error: unknown) => void;
}

/** 심각한 사건의 앞뒤를 파일로 남긴다 */
export function createIncidentCapture({ recorder, captures, everyMs = 60_000, afterMs = 2000, onError }: IncidentCaptureOptions) {
  let startedAt = -Infinity;
  let pending: { timer: ReturnType<typeof setTimeout>; save: () => Promise<void> } | null = null;
  return {
    onIncident({ severity, name }: IncidentInput): void {
      const now = Date.now();
      if (severity !== 'critical' || pending || now - startedAt < everyMs) return;
      startedAt = now;
      const save = async () => {
        pending = null;
        await captures.saveBundle(recorder.snapshot(name)).catch((error: unknown) => onError?.(error));
      };
      const timer = setTimeout(() => void save(), afterMs);
      timer.unref();
      pending = { timer, save };
    },
    /** 기다리던 것이 있으면 지금 쓴다 */
    async dispose(): Promise<void> {
      if (!pending) return;
      clearTimeout(pending.timer);
      await pending.save();
    },
  };
}
