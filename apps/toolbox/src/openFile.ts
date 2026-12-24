import {
  createOutlineEditorStore,
  createOutlineModel,
  generateNodeId,
  parseOutline,
  serializeOutline,
  type OutlineDocument,
  type OutlineEditorStore,
  type OutlineModel,
} from 'editor-outline';
import { linkCalls, tidyHistory, type LibraryFile, type SequencePort } from 'editor-sequence';
import { FileProblem, type Files, type FileText } from './files';
import { mergeDocuments, type Clash, type Side } from './merge';
import { compare } from './review';

export type FileState =
  | { kind: 'saved' }
  /** 저장을 기다리거나 저장하는 중 */
  | { kind: 'changed' }
  /** 다른 곳에서도 같은 줄의 같은 칸을 고쳤다. 정할 때까지 저장하지 않는다 */
  | { kind: 'conflict'; clashes: Clash[] }
  | { kind: 'failed'; message: string };

export interface OpenFile {
  model: OutlineModel;
  store: OutlineEditorStore;
  port: SequencePort;
  getPath: () => string;
  /** 이름을 바꾸거나 옮긴 뒤에 부른다 */
  setPath: (path: string) => void;
  getState: () => FileState;
  subscribe: (listener: () => void) => () => void;
  /** 기다리던 저장을 바로 한다. 다 저장했으면 true */
  flush: () => Promise<boolean>;
  /** 이 파일이 바깥에서 바뀌었을지 모를 때 부른다 */
  checkDisk: () => Promise<void>;
  /** 겹친 곳마다 고른 쪽으로 합친다. 고르는 사이에 또 바뀐 곳은 다시 묻는다 */
  resolve: (choices: ReadonlyMap<string, { side: Side; clash: Clash }>) => Promise<void>;
  dispose: () => void;
}

const WAIT_MS = 500;

/**
 * onMerged: 다른 곳에서 고친 것과 묻지 않고 합쳤을 때. kept는 한쪽이 지웠지만 다른 쪽이 고쳐서 남긴 줄
 * getLibrary: 이름만 적힌 부르기를 이을 다른 그림들
 */
export async function openFile(
  files: Pick<Files, 'readFile' | 'writeFile'>,
  firstPath: string,
  onMerged: (kept: readonly string[]) => void = () => {},
  getLibrary: () => readonly LibraryFile[] = () => [],
): Promise<OpenFile> {
  const tidy = (document: OutlineDocument) => tidyDocument(document, getLibrary());
  let path = firstPath;
  const first = await files.readFile(path);
  let version = first.version;
  const opened = parse(first.content);
  const model = createOutlineModel(tidy(opened));
  const store = createOutlineEditorStore(model);

  let state: FileState = { kind: 'saved' };
  const listeners = new Set<() => void>();
  const set = (next: FileState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };

  /** 파일과 같다고 아는 마지막 모습. 합칠 때는 여기서 갈라진 것으로 본다 */
  let written = opened;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> | null = null;

  const write = async () => {
    const document = model.getDocument();
    try {
      version = (await files.writeFile(path, serializeOutline(document), version)).version ?? version;
      written = document;
      set({ kind: model.getDocument() === document ? 'saved' : 'changed' });
    } catch (error) {
      if (!(error instanceof FileProblem && error.code === 'CONFLICT')) return set({ kind: 'failed', message: messageOf(error) });
      try {
        reconcile(await files.readFile(path));
      } catch (problem) {
        set({ kind: 'failed', message: messageOf(problem) });
      }
    }
  };
  const flush = async (): Promise<boolean> => {
    clearTimeout(timer);
    // 저장하는 사이에 더 고쳤으면 이어서 한 번 더 저장한다
    while (state.kind !== 'conflict' && model.getDocument() !== written) {
      saving ??= write().finally(() => (saving = null));
      await saving;
      if (state.kind === 'failed') return false;
    }
    await saving;
    return state.kind === 'saved';
  };
  /** 파일의 것과 내 것을 합친다. 겹친 곳이 남으면 아무것도 바꾸지 않고 묻는다 */
  const reconcile = (now: FileText, choices?: Parameters<OpenFile['resolve']>[0]) => {
    const theirs = parse(now.content);
    const mine = model.getDocument();
    const isMine = mine !== written;
    const merged = isMine ? mergeDocuments(written, mine, theirs, choices) : { document: theirs, kept: [] };
    if ('clashes' in merged) {
      clearTimeout(timer);
      return set({ kind: 'conflict', clashes: merged.clashes });
    }
    version = now.version;
    written = theirs;
    state = { kind: 'saved' };
    model.replace(tidy(merged.document));
    if (!isMine) return set({ kind: model.getDocument() === written ? 'saved' : 'changed' });
    set({ kind: 'changed' });
    if (!choices) onMerged(merged.kept);
  };

  const changed = () => {
    if (model.getDocument() === written || state.kind === 'conflict') return;
    set({ kind: 'changed' });
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), WAIT_MS);
  };
  const unsubscribe = model.subscribe(changed);

  // 열면서 줄인 history와 이은 부르기도 저장한다
  if (model.getDocument() !== written) changed();

  return {
    model,
    store,
    port: {
      getRoots: model.getRoots,
      subscribe: model.subscribe,
      apply: (requests) => store.getState().applyPatch(requests).flatMap((result) => (result.ok ? (result.createdIds ?? []) : [])),
      batch: (change) => void store.getState().batch(change),
      undo: () => void store.getState().undo(),
      redo: () => void store.getState().redo(),
    },
    getPath: () => path,
    setPath: (next) => void (path = next),
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    flush,
    async checkDisk() {
      // 내가 저장한 것도 알림으로 온다. 새 버전을 받은 뒤에 견준다
      await saving;
      const asked = path;
      try {
        const now = await files.readFile(asked);
        if (asked !== path || now.version === version) return;
        // 그사이 저장을 시작했으면 저장하다가 알아채고 합친다
        if (!saving) reconcile(now);
      } catch (error) {
        if (asked === path) set({ kind: 'failed', message: messageOf(error) });
      }
    },
    async resolve(choices) {
      try {
        reconcile(await files.readFile(path), choices);
        await flush();
      } catch (error) {
        set({ kind: 'failed', message: messageOf(error) });
      }
    },
    dispose() {
      clearTimeout(timer);
      unsubscribe();
    },
  };
}

/** 끝난 버전에 통째로 담긴 모습은 패치 노트로 줄이고, 이름만 적힌 부르기는 원문에 잇는다 */
function tidyDocument(document: OutlineDocument, library: readonly LibraryFile[]): OutlineDocument {
  const rootNodes = linkCalls(tidyHistory(document.rootNodes, compare, generateNodeId), library, generateNodeId) as OutlineDocument['rootNodes'];
  return rootNodes === document.rootNodes ? document : { ...document, rootNodes, updatedAt: Date.now() };
}

function parse(content: string): OutlineDocument {
  const result = parseOutline(content);
  if (!result.success) throw new Error('아웃라인 파일로 읽을 수 없습니다.');
  return result.document;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
