import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Session } from 'node:inspector/promises';
import type { FlightBundle } from '../core/flightRecorder';
import type { Telemetry } from '../core/telemetry';

export interface CaptureStoreOptions {
  folder: string;
  /** 종류마다 남겨 둘 개수. 넘으면 오래된 것부터 지운다. 기본 묶음 10, 프로파일 5 */
  keep?: { bundle?: number; cpu?: number };
  telemetry?: Pick<Telemetry, 'profile'>;
}
export interface Capture {
  path: string;
  durationMs: number;
  bytes: number;
}
export interface CaptureStore {
  saveBundle(bundle: FlightBundle): Promise<Capture>;
  /** 이 프로세스의 CPU 프로파일. 개발자 도구에서 연다. 코드의 자리가 들어 있으니 밖으로 보내지 않는다 */
  captureCpu(durationMs?: number): Promise<Capture>;
}

const PATTERNS = { bundle: /^bundle-\d+-[\w-]+\.json$/, cpu: /^cpu-\d+\.cpuprofile$/ };

/** 묶음과 프로파일을 한 폴더에 둔다. 스스로 만든 이름의 파일만, 정한 개수를 넘을 때만 지운다 */
export function createCaptureStore({ folder, keep: { bundle: keepBundles = 10, cpu: keepCpu = 5 } = {}, telemetry }: CaptureStoreOptions): CaptureStore {
  const keep = { bundle: keepBundles, cpu: keepCpu };
  // 이름의 가운데가 만든 시각이다
  const madeAt = (name: string) => Number(name.split(/[-.]/)[1]);
  const save = async (kind: keyof typeof PATTERNS, name: string, content: object, durationMs: number): Promise<Capture> => {
    const text = JSON.stringify(content);
    const path = join(folder, name);
    await mkdir(folder, { recursive: true });
    await writeFile(path, text, 'utf8');
    const own = (await readdir(folder)).filter((file) => PATTERNS[kind].test(file)).sort((a, b) => madeAt(b) - madeAt(a));
    await Promise.all(own.slice(keep[kind]).map((file) => rm(join(folder, file), { force: true })));
    const bytes = Buffer.byteLength(text);
    telemetry?.profile({ name: `capture.${kind}`, profileKind: kind, path: `${basename(folder)}/${name}`, durationMs, bytes });
    return { path, durationMs, bytes };
  };
  return {
    saveBundle(bundle) {
      const reason = bundle.reason.replace(/[^\w-]+/g, '-').slice(0, 40) || 'manual';
      return save('bundle', `bundle-${bundle.capturedAt}-${reason}.json`, bundle, bundle.windowMs);
    },
    async captureCpu(durationMs = 5000) {
      const session = new Session();
      session.connect();
      try {
        await session.post('Profiler.enable');
        await session.post('Profiler.start');
        await new Promise((resolve) => setTimeout(resolve, durationMs));
        const { profile } = await session.post('Profiler.stop');
        return await save('cpu', `cpu-${Date.now()}.cpuprofile`, profile, durationMs);
      } finally {
        session.disconnect();
      }
    },
  };
}
