import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import type { Checkpoint, CheckpointStorage, IndexedFile } from '../contract/types';

/** 지문을 뜨는 방법이나 모양을 바꾸면 올린다. 다르면 모두 다시 읽는다 */
const INDEX_VERSION = 1;
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/**
 * 폴더에 체크포인트를 남긴다. 목록은 checkpoints/<id>.json, 내용은 contents/<해시 앞 두 자리>/<해시>.gz,
 * 마지막으로 읽은 작업 폴더의 지문은 index.json(지워도 다시 만들어진다).
 * 도중에 꺼져도 반쯤 쓴 파일이 남지 않게 옆에 다 쓴 뒤 이름을 바꾼다.
 */
export function createDiskStorage(folder: string): CheckpointStorage {
  const listFolder = join(folder, 'checkpoints');
  const contentsFolder = join(folder, 'contents');
  const indexPath = join(folder, 'index.json');
  const contentPath = (hash: string) => {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error(`잘못된 내용 번호: ${hash}`);
    return join(contentsFolder, hash.slice(0, 2), `${hash}.gz`);
  };
  const checkpointPath = (id: string) => {
    if (!/^[\w-]+$/.test(id)) throw new Error(`잘못된 체크포인트 번호: ${id}`);
    return join(listFolder, `${id}.json`);
  };
  const save = async (path: string, data: string | Uint8Array) => {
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
  };
  const names = (path: string) => readdir(path).catch((error) => (missing(error) ? [] : Promise.reject(error)));

  return {
    async list() {
      const found = (await names(listFolder)).filter((name) => name.endsWith('.json'));
      const checkpoints = await Promise.all(found.map(async (name) => JSON.parse(await readFile(join(listFolder, name), 'utf8')) as Checkpoint));
      return checkpoints.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
    },
    save: (checkpoint) => save(checkpointPath(checkpoint.id), JSON.stringify(checkpoint)),
    remove: (id) => rm(checkpointPath(id), { force: true }),
    hasContent: (hash) => stat(contentPath(hash)).then(() => true, (error) => (missing(error) ? false : Promise.reject(error))),
    async readContent(hash) {
      try {
        return new Uint8Array(await promisify(gunzip)(await readFile(contentPath(hash))));
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    writeContent: async (hash, bytes) => save(contentPath(hash), await promisify(gzip)(bytes)),
    async readIndex() {
      try {
        const { version, files } = JSON.parse(await readFile(indexPath, 'utf8')) as { version: number; files: IndexedFile[] };
        return version === INDEX_VERSION && Array.isArray(files) ? files : null;
      } catch {
        return null;
      }
    },
    writeIndex: (files) => save(indexPath, JSON.stringify({ version: INDEX_VERSION, files })),
    async keepContents(hashes) {
      for (const group of await names(contentsFolder)) {
        for (const name of await names(join(contentsFolder, group))) {
          if (!hashes.has(name.replace(/\.gz$/, ''))) await rm(join(contentsFolder, group, name), { force: true });
        }
      }
    },
  };
}
