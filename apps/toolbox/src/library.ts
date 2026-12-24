import { parseOutline } from 'editor-outline';
import { toLibraryFile, type LibraryFile } from 'editor-sequence';
import type { FileChange, Files } from './files';
import { isSequence, parentOf, titleOf } from './tree';

/** 폴더 안의 시퀀스 그림을 모두 읽어 두고, 바뀌면 따라간다. 서로 불러 쓰는 그림을 찾는 데 쓴다 */
export interface Library {
  getFiles: () => readonly LibraryFile[];
  subscribe: (listener: () => void) => () => void;
  pathOf: (id: string) => string | undefined;
  /** 처음 읽기가 끝날 때까지 */
  ready: Promise<void>;
  dispose: () => void;
}

type Source = Pick<Files, 'listDir' | 'readFile' | 'watch'>;

export function createLibrary(files: Source, onProblem: (error: unknown) => void = () => {}): Library {
  /** 경로마다. 읽지 못한 파일은 없다 */
  let known = new Map<string, LibraryFile>();
  let list: readonly LibraryFile[] = [];
  const listeners = new Set<() => void>();
  const publish = (next: Map<string, LibraryFile>) => {
    known = next;
    list = [...next].sort(([a], [b]) => a.localeCompare(b, 'ko')).map(([, file]) => file);
    for (const listener of [...listeners]) listener();
  };

  const read = async (path: string): Promise<[string, LibraryFile][]> => {
    try {
      const result = parseOutline((await files.readFile(path)).content);
      if (!result.success) return [];
      const { id, rootNodes } = result.document;
      return [[path, toLibraryFile({ id, name: titleOf(path), folder: parentOf(path), roots: rootNodes })]];
    } catch {
      // 읽는 사이에 지워졌거나 옮겨졌다. 곧 그 알림이 온다
      return [];
    }
  };
  const find = async (folder: string): Promise<string[]> => {
    const entries = await files.listDir(folder);
    const found = await Promise.all(entries.map(({ path, kind }) => (kind === 'directory' ? find(path) : isSequence(path) ? [path] : [])));
    return found.flat();
  };
  const readAll = async (paths: readonly string[]) => (await Promise.all(paths.map(read))).flat();

  // 읽는 사이에 또 바뀌어도 나중 것이 남도록 한 줄로 세운다
  let queue = Promise.resolve();
  const enqueue = (work: () => Promise<void>) => (queue = queue.then(work).catch(onProblem));
  const scan = () => enqueue(async () => publish(new Map(await readAll(await find('')))));
  const refresh = (paths: readonly string[]) =>
    enqueue(async () => {
      const next = new Map(known);
      for (const path of paths) next.delete(path);
      for (const [path, file] of await readAll(paths)) next.set(path, file);
      publish(next);
    });

  const ready = scan();
  const stop = files.watch(null, (events: readonly FileChange[]) => {
    const paths = [...new Set(events.map((event) => event.path))];
    // 내용만 바뀐 파일은 그것만, 새로 생기거나 옮긴 것이 있으면 모두 다시 읽는다
    if (events.every((event) => !event.oldPath && known.has(event.path))) void refresh(paths);
    else void scan();
  });

  return {
    getFiles: () => list,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pathOf: (id) => [...known].find(([, file]) => file.id === id)?.[0],
    ready,
    dispose: stop,
  };
}
