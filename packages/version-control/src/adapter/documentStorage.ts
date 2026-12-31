import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DocumentHistory, DocumentStorage } from '../contract/types';
import { createContentFiles, namesIn, writeWhole } from './contentFiles';

/** 폴더에 문서마다의 버전을 남긴다. 이력은 documents/<id>.json, 내용은 contents에. 체크포인트의 폴더와 함께 쓰지 않는다 */
export function createDocumentStorage(folder: string): DocumentStorage {
  const listFolder = join(folder, 'documents');
  return {
    ...createContentFiles(join(folder, 'contents')),
    async list() {
      const names = (await namesIn(listFolder)).filter((name) => name.endsWith('.json'));
      return Promise.all(names.map(async (name) => JSON.parse(await readFile(join(listFolder, name), 'utf8')) as DocumentHistory));
    },
    async save(history) {
      if (!/^[\w-]+$/.test(history.id)) throw new Error(`잘못된 문서 번호: ${history.id}`);
      await writeWhole(join(listFolder, `${history.id}.json`), JSON.stringify(history));
    },
  };
}
