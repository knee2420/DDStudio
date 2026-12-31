import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { summaryOf } from '../contract/summary';
import type { Checkpoint, CheckpointStorage, CheckpointSummary, IndexedFile } from '../contract/types';
import { createContentFiles, isMissing, namesIn, writeWhole } from './contentFiles';

/** 지문을 뜨는 방법이나 모양을 바꾸면 올린다. 다르면 모두 다시 읽는다 */
const INDEX_VERSION = 1;
const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id, 'en', { numeric: true });

/**
 * 폴더에 체크포인트를 남긴다. 파일 목록은 checkpoints/<id>.json, 내용은 contents/<해시 앞 두 자리>/<해시>.gz,
 * 목록에 보일 것은 summaries/<id>.json, 마지막으로 읽은 작업 폴더의 지문은 index.json(뒤의 둘은 지워도 다시 만들어진다).
 */
export function createDiskStorage(folder: string): CheckpointStorage {
  const listFolder = join(folder, 'checkpoints');
  const indexPath = join(folder, 'index.json');
  const pathIn = (group: 'checkpoints' | 'summaries', id: string) => {
    if (!/^[\w-]+$/.test(id)) throw new Error(`잘못된 체크포인트 번호: ${id}`);
    return join(folder, group, `${id}.json`);
  };
  const ids = async () => (await namesIn(listFolder)).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length));
  const read = async (id: string) => JSON.parse(await readFile(pathIn('checkpoints', id), 'utf8')) as Checkpoint;
  const saveSummary = async (checkpoint: Checkpoint): Promise<CheckpointSummary> => {
    const summary = summaryOf(checkpoint);
    // 빨리 읽으려고 두는 것이라 남기지 못해도 다음에 다시 만든다
    await writeWhole(pathIn('summaries', checkpoint.id), JSON.stringify(summary)).catch(() => undefined);
    return summary;
  };
  const readSummary = async (id: string) => {
    try {
      return JSON.parse(await readFile(pathIn('summaries', id), 'utf8')) as CheckpointSummary;
    } catch {
      return saveSummary(await read(id));
    }
  };

  return {
    ...createContentFiles(join(folder, 'contents')),
    list: async () => (await Promise.all((await ids()).map(read))).sort(byId),
    summaries: async () => (await Promise.all((await ids()).map(readSummary))).sort(byId),
    async get(id) {
      try {
        return await read(id);
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    async save(checkpoint) {
      await writeWhole(pathIn('checkpoints', checkpoint.id), JSON.stringify(checkpoint));
      await saveSummary(checkpoint);
    },
    async remove(id) {
      await rm(pathIn('checkpoints', id), { force: true });
      await rm(pathIn('summaries', id), { force: true });
    },
    async readIndex() {
      try {
        const { version, files } = JSON.parse(await readFile(indexPath, 'utf8')) as { version: number; files: IndexedFile[] };
        return version === INDEX_VERSION && Array.isArray(files) ? files : null;
      } catch {
        return null;
      }
    },
    writeIndex: (files) => writeWhole(indexPath, JSON.stringify({ version: INDEX_VERSION, files })),
  };
}
