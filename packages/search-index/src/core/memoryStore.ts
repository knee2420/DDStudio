import type { IndexRecord, IndexStore } from '../contract/types';

/** 끄면 사라지는 저장소. 시험과 써 보기에 쓴다 */
export function createMemoryStore(): IndexStore {
  const entries = new Map<string, { record: IndexRecord; terms: ReadonlySet<string> }>();
  return {
    load: async () => [...entries.values()].map(({ record }) => record),
    async put(added) {
      for (const { record, terms } of added) entries.set(record.path, { record, terms: new Set(terms) });
    },
    async remove(paths) {
      for (const path of paths) entries.delete(path);
    },
    find: async (terms) => [...entries.values()].filter((entry) => terms.every((term) => entry.terms.has(term))).map(({ record }) => record.path),
  };
}
