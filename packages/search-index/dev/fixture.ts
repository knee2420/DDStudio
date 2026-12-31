import { createMemoryStore, createSearchIndex, markdownExtractor, type CreateLinkResolver, type IndexStore, type LinkKeys } from '../src';

/** 시험용 규칙 : 확장자를 뗀 이름이나 맨 위부터의 경로 */
export const nameResolver: CreateLinkResolver = (paths) => {
  const stem = (path: string) => path.replace(/\.md$/, '');
  const same = (target: string) => paths.filter((path) => stem(path) === stem(target) || stem(path).endsWith(`/${stem(target)}`));
  return {
    resolve: (target, from) => {
      const found = same(target);
      const folder = from.split('/').slice(0, -1).join('/');
      return found.find((path) => path.split('/').slice(0, -1).join('/') === folder) ?? found[0] ?? null;
    },
    write: (path) => (same(path.split('/').at(-1)!).length > 1 ? stem(path) : stem(path.split('/').at(-1)!)),
  };
};

/** 위의 규칙에 맞는 이름 열쇠 */
export const nameKeys: LinkKeys = { ofTarget: (target) => nameKeys.ofPath(target), ofPath: (path) => path.replace(/\.md$/, '').split('/').at(-1)! };

/** 폴더 하나를 흉내 낸다. 무엇을 읽었는지 남긴다 */
export function createFolder(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial).map(([path, content]) => [path, { content, stamp: '1' }]));
  const reads: string[] = [];
  let clock = 1;
  return {
    files,
    reads,
    write: (path: string, content: string) => void files.set(path, { content, stamp: String((clock += 1)) }),
    port: {
      list: async (path: string) => [...files].filter(([each]) => path === '' || each === path || each.startsWith(`${path}/`)).map(([each, { stamp }]) => ({ path: each, stamp })),
      read: async (path: string) => {
        reads.push(path);
        return files.get(path)?.content ?? null;
      },
    },
  };
}

export function indexOf(folder: ReturnType<typeof createFolder>, { store = createMemoryStore(), version = '1' }: { store?: IndexStore; version?: string } = {}) {
  return createSearchIndex({ files: folder.port, store, version, extractorFor: (path) => (path.endsWith('.md') ? markdownExtractor : null), createResolver: nameResolver, linkKeys: nameKeys });
}
