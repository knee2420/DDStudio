import { mkdir, writeFile } from 'node:fs/promises';
import { Session } from 'node:inspector/promises';
import { dirname, join } from 'node:path';
import type { FlightBundle } from '../core/flightRecorder';
import type { Telemetry } from '../core/telemetry';

export interface CpuProfileOptions {
  /** 채집 시간(ms). 기본 5000ms */
  durationMs?: number;
  /** 저장 폴더. 파일명은 cpu-<timestamp>.cpuprofile로 생성된다 */
  folder: string;
  /** 채집 완료 후 기록할 telemetry */
  telemetry?: Pick<Telemetry, 'profile'>;
}

export interface CapturedArtifact {
  path: string;
  durationMs: number;
  bytes: number;
}

/** Node V8 CPU 프로파일(.cpuprofile)을 온디맨드로 채집해 파일로 저장한다 */
export async function captureCpuProfile({ durationMs = 5000, folder, telemetry }: CpuProfileOptions): Promise<CapturedArtifact> {
  const session = new Session();
  const startedAt = performance.now();
  session.connect();
  try {
    await session.post('Profiler.enable');
    await session.post('Profiler.start');
    await new Promise((resolve) => setTimeout(resolve, durationMs));
    const { profile } = await session.post('Profiler.stop');
    const json = JSON.stringify(profile);
    const outPath = join(folder, `cpu-${Date.now()}.cpuprofile`);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, json, 'utf8');
    const actualMs = Math.round(performance.now() - startedAt);
    const bytes = Buffer.byteLength(json, 'utf8');
    telemetry?.profile({ name: 'profile.cpu', profileKind: 'cpu', path: outPath, durationMs: actualMs, bytes });
    return { path: outPath, durationMs: actualMs, bytes };
  } finally {
    session.disconnect();
  }
}

/** FlightRecorder가 만든 블랙박스 덤프를 incidents 폴더에 JSON 파일로 저장한다 */
export async function writeFlightBundle(
  folder: string,
  bundle: FlightBundle,
  telemetry?: Pick<Telemetry, 'profile'>,
): Promise<CapturedArtifact> {
  const safeReason = bundle.reason.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32) || 'dump';
  const outPath = join(folder, `bundle-${bundle.capturedAt}-${safeReason}.json`);
  const json = JSON.stringify(bundle, null, 2);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, json, 'utf8');
  const bytes = Buffer.byteLength(json, 'utf8');
  telemetry?.profile({ name: `bundle.${safeReason}`, profileKind: 'bundle', path: outPath, durationMs: bundle.windowMs, bytes });
  return { path: outPath, durationMs: bundle.windowMs, bytes };
}
