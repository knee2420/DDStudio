import en from '../../locales/en.json';
import ko from '../../locales/ko.json';
import { findInText, rankItems } from '../core/match';
import type { IdMap, PaletteItem, PaletteProvider, SearchGroup, SearchProvider, TreeProvider } from '../core/types';

/** 파일을 다루는 쪽이 갖춰야 할 모양. filesystem의 FileSystemProvider를 그대로 넣을 수 있다. 경로는 '/'로 나눈다 */
export interface FilePort {
  listDir(dir?: string, options?: { recursive?: boolean }): Promise<readonly { path: string; name: string; kind: 'file' | 'directory' }[]>;
  readFile(path: string): Promise<{ content: string }>;
  rename(from: string, to: string): Promise<void>;
  /** 여러 개를 한 번에 옮긴다. 없으면 rename을 하나씩 부른다 */
  renameAll?(moves: readonly { from: string; to: string }[]): Promise<void>;
  watch(pattern: null, listener: (events: readonly { path: string; oldPath?: string }[]) => void): () => void;
}

type FileEntry = Awaited<ReturnType<FilePort['listDir']>>[number];
export interface FileProviderOptions {
  language?: 'ko' | 'en';
  /** 늘어놓는 차례. 폴더는 늘 먼저다. 비우면 이름 차례 */
  compare?: (a: FileEntry, b: FileEntry) => number;
}

const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null);
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const join = (dir: string | null, name: string) => (dir === null ? name : `${dir}/${name}`);

/** 경로가 from에서 to로 바뀔 때 그 아래 경로까지 따라 바꾼다. 앱이 열린 탭의 경로를 맞출 때도 쓴다 */
export function moveIds(moves: readonly { from: string; to: string }[]): IdMap {
  return (id) => {
    const move = moves.find(({ from }) => id === from || id.startsWith(`${from}/`));
    return move ? move.to + id.slice(move.from.length) : id;
  };
}

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function createFileTreeProvider(files: FilePort, { language = 'ko', compare: compareEntries }: FileProviderOptions = {}): TreeProvider {
  const text = { ko, en }[language];
  /** 마지막으로 읽은 폴더 내용. 같은 이름을 미리 알려 주는 데만 쓴다 */
  const names = new Map<string | null, string[]>();
  const compare = new Intl.Collator(language, { numeric: true, sensitivity: 'base' }).compare;

  return {
    async getChildren(parentId) {
      const entries = await files.listDir(parentId ?? '');
      names.set(parentId, entries.map((entry) => entry.name));
      const isFolder = (entry: FileEntry) => entry.kind === 'directory';
      return [...entries]
        .sort((a, b) => Number(isFolder(b)) - Number(isFolder(a)) || (compareEntries?.(a, b) ?? 0) || compare(a.name, b.name))
        .map((entry) => ({ id: entry.path, label: entry.name, isFolder: isFolder(entry) }));
    },
    onDidChange: (listener) =>
      files.watch(null, (events) => {
        const paths = events.flatMap((event) => (event.oldPath === undefined ? [event.path] : [event.path, event.oldPath]));
        // 폴더째로 생기면 그 안의 파일만 알려 오기도 하므로 위 폴더도 모두 함께 본다
        listener([...new Set([null, ...paths.flatMap(ancestors)])]);
      }),
    getAncestors: ancestors,
    validateName(id, name) {
      if (!name) return text.nameEmpty;
      if (FORBIDDEN.test(name) || /[. ]$/.test(name) || RESERVED.test(name)) return text.nameInvalid;
      const taken = (names.get(parentOf(id)) ?? []).some((other) => other !== nameOf(id) && other.toLowerCase() === name.toLowerCase());
      return taken ? text.nameTaken : null;
    },
    async rename(id, name) {
      const to = join(parentOf(id), name);
      await files.rename(id, to);
      return moveIds([{ from: id, to }]);
    },
    async move(ids, targetId) {
      const moves = ids.map((id) => ({ from: id, to: join(targetId, nameOf(id)) }));
      if (files.renameAll) await files.renameAll(moves);
      else for (const { from, to } of moves) await files.rename(from, to);
      return moveIds(moves);
    },
  };
}

function ancestors(path: string): string[] {
  const parts = path.split('/').slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
}

/** 이름으로 파일을 찾아 연다. 목록은 열 때 한 번 읽고, 파일이 바뀌면 다음에 다시 읽는다 */
export function createFileOpenProvider(
  files: Pick<FilePort, 'listDir'>,
  options: { prefix?: string; placeholder?: string; open: (path: string) => void | Promise<void> },
): PaletteProvider {
  let all: PaletteItem[] = [];
  return {
    prefix: options.prefix ?? '',
    placeholder: options.placeholder,
    async getItems(query, signal) {
      if (!query || all.length === 0) {
        const entries = await files.listDir('', { recursive: true });
        if (signal.aborted) return [];
        all = entries
          .filter((entry) => entry.kind === 'file')
          .map((entry) => ({ id: entry.path, label: entry.name, detail: parentOf(entry.path) ?? undefined }));
      }
      return rankItems(query, all);
    },
    run: (item) => options.open(item.id),
  };
}

const TEXT_FILE = /\.(md|markdown|txt|json|jsonl|outline|csv|tsv|ya?ml|toml|html?|css|xml|svg|[cm]?[jt]sx?|py)$/i;

/**
 * 색인 없이 글 파일을 하나씩 읽어 찾는다. 수백 개까지는 쓸 만하고, 더 많으면 색인을 쓰는 SearchProvider로 바꾼다.
 */
export function createFileSearchProvider(files: Pick<FilePort, 'listDir' | 'readFile'>, options: { maxMatches?: number } = {}): SearchProvider {
  const max = options.maxMatches ?? 500;
  return {
    async search(query, signal) {
      const groups: SearchGroup[] = [];
      let left = max;
      for (const entry of await files.listDir('', { recursive: true })) {
        if (signal.aborted || left <= 0) break;
        if (entry.kind !== 'file' || !TEXT_FILE.test(entry.path)) continue;
        // 읽는 사이에 지워졌거나 너무 큰 파일 하나 때문에 전체를 실패로 만들지 않는다
        const file = await files.readFile(entry.path).catch(() => null);
        const matches = file ? findInText(file.content, query, left) : [];
        if (matches.length === 0) continue;
        left -= matches.length;
        groups.push({ id: entry.path, label: entry.name, detail: parentOf(entry.path) ?? undefined, matches });
      }
      return { groups, truncated: left <= 0 };
    },
  };
}
