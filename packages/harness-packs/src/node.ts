import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export type HarnessPackFiles = Readonly<Record<string, string>>;
export type HarnessPackBundle = Readonly<Record<string, HarnessPackFiles>>;

const THIS_DIR = dirname(fileURLToPath(import.meta.url));

/** 디스크 상의 `packages/harness-packs` 루트 디렉터리. */
export const HARNESS_PACKS_ROOT = resolve(THIS_DIR, '..');

function walkFiles(dir: string, root: string, out: Record<string, string>): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, root, out);
    } else if (entry.isFile() && /\.(json|md)$/i.test(entry.name)) {
      const rel = relative(root, full).split(sep).join('/');
      out[rel] = readFileSync(full, 'utf-8');
    }
  }
}

/**
 * 디스크에서 `pack.json`을 가진 모든 하네스 팩을 읽어 번들로 반환한다.
 * `rootDir` 생략 시 `HARNESS_PACKS_ROOT`를 사용한다.
 */
export function loadHarnessPacksFromDisk(rootDir = HARNESS_PACKS_ROOT): HarnessPackBundle {
  const bundle: Record<string, Record<string, string>> = {};
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const packDir = join(rootDir, entry.name);
    if (!existsSync(join(packDir, 'pack.json'))) continue;
    const files: Record<string, string> = {};
    walkFiles(packDir, packDir, files);
    bundle[entry.name] = files;
  }
  return bundle;
}

export interface DiskPackReader {
  readonly rootDir: string;
  resolvePath(ref: string): string;
  readText(ref: string): string;
  readJson<T = unknown>(ref: string): T;
  packs(): readonly string[];
  snapshot(): HarnessPackBundle;
}

/**
 * `mtimeMs`를 확인해 디스크의 `.md`/`.json` 파일이 수정되면 재시작 없이 즉시 다시 읽는 Node 전용 리더.
 */
export function createDiskPackReader(rootDir = HARNESS_PACKS_ROOT): DiskPackReader {
  const textCache = new Map<string, { mtimeMs: number; value: string }>();
  const jsonCache = new Map<string, { mtimeMs: number; value: unknown }>();

  const resolvePath = (ref: string): string => {
    const idx = ref.indexOf(':');
    if (idx <= 0 || idx === ref.length - 1) {
      throw new Error(`팩 참조 형식은 '<pack>:<path>' 이어야 합니다: ${ref}`);
    }
    const pack = ref.slice(0, idx).trim();
    const rel = ref.slice(idx + 1).replace(/\\/g, '/').replace(/^\/+/, '');
    const base = resolve(rootDir, pack);
    const target = resolve(base, rel);
    if (target !== base && !target.startsWith(`${base}${sep}`)) {
      throw new Error(`허용되지 않는 팩 경로입니다: ${ref}`);
    }
    return target;
  };

  const readText = (ref: string): string => {
    const filePath = resolvePath(ref);
    const { mtimeMs } = statSync(filePath);
    const hit = textCache.get(filePath);
    if (hit && hit.mtimeMs === mtimeMs) return hit.value;
    const value = readFileSync(filePath, 'utf-8');
    textCache.set(filePath, { mtimeMs, value });
    return value;
  };

  const readJson = <T = unknown>(ref: string): T => {
    const filePath = resolvePath(ref);
    const { mtimeMs } = statSync(filePath);
    const hit = jsonCache.get(filePath);
    if (hit && hit.mtimeMs === mtimeMs) return hit.value as T;
    const value = JSON.parse(readText(ref)) as T;
    jsonCache.set(filePath, { mtimeMs, value });
    return value;
  };

  return {
    rootDir,
    resolvePath,
    readText,
    readJson,
    packs: () =>
      readdirSync(rootDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(join(rootDir, d.name, 'pack.json')))
        .map((d) => d.name)
        .sort(),
    snapshot: () => loadHarnessPacksFromDisk(rootDir),
  };
}
