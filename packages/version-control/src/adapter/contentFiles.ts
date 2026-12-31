import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';

export const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';
/** 폴더가 없으면 빈 목록 */
export const namesIn = (path: string): Promise<string[]> => readdir(path).catch((error: unknown) => (isMissing(error) ? [] : Promise.reject(error)));

/** 도중에 꺼져도 반쯤 쓴 파일이 남지 않게 옆에 다 쓴 뒤 이름을 바꾼다 */
export async function writeWhole(path: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const file = await open(temporary, 'wx');
    try {
      await file.writeFile(data);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** 내용은 <폴더>/<해시 앞 두 자리>/<해시>.gz에 한 번만 담는다 */
export function createContentFiles(folder: string) {
  const pathOf = (hash: string) => {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error(`잘못된 내용 번호: ${hash}`);
    return join(folder, hash.slice(0, 2), `${hash}.gz`);
  };
  return {
    hasContent: (hash: string): Promise<boolean> => stat(pathOf(hash)).then(() => true, (error: unknown) => (isMissing(error) ? false : Promise.reject(error))),
    async readContent(hash: string): Promise<Uint8Array | null> {
      try {
        return new Uint8Array(await promisify(gunzip)(await readFile(pathOf(hash))));
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    writeContent: async (hash: string, bytes: Uint8Array): Promise<void> => writeWhole(pathOf(hash), await promisify(gzip)(bytes)),
    async keepContents(hashes: ReadonlySet<string>): Promise<void> {
      for (const group of await namesIn(folder)) {
        for (const name of await namesIn(join(folder, group))) {
          if (!hashes.has(name.replace(/\.gz$/, ''))) await rm(join(folder, group, name), { force: true });
        }
      }
    },
  };
}
