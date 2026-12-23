import type { DiffTools, FileContent, FileDiffEntry, FileMeta, WorkspaceHost } from '../contract/types';
import { normalizePath } from '../lib/paths';
import { diffWorkspace } from '../review/workspaceDiff';
import { metaOf, type Checkpoints } from './checkpoints';

export interface ChangeState {
  /** 기준 체크포인트와 다른 파일. 기준이 없으면 비어 있다 */
  changes: readonly FileDiffEntry[];
  baselineId: string | null;
  /** 작업 폴더를 한 번은 다 읽었는지. 그 전에는 "바뀐 것 없음"이라고 말할 수 없다 */
  isReady: boolean;
  /** 마지막 읽기가 실패한 이유. changes는 그 전 모습으로 남는다 */
  error: string | null;
}

export interface ChangeTracker {
  getState(): ChangeState;
  subscribe(listener: () => void): () => void;
  /** 파일 감시가 알려 준 경로만 다시 읽는다. 인자가 없으면 모두 읽는다. 실패는 던지지 않고 error에 담으며, 다음에 다시 시도한다 */
  refresh(paths?: readonly string[]): Promise<void>;
  /** 무엇과 견줄지. 파일은 다시 읽지 않는다. 없는 체크포인트면 던진다 */
  setBaseline(checkpointId: string | null): Promise<void>;
}

/** 큰 파일이 한꺼번에 메모리에 올라오지 않도록 */
const READ_AT_ONCE = 16;

export function createChangeTracker(host: WorkspaceHost, checkpoints: Checkpoints, tools: DiffTools): ChangeTracker {
  let state: ChangeState = { changes: [], baselineId: null, isReady: false, error: null };
  const listeners = new Set<() => void>();
  let baseline: Record<string, FileMeta> | null = null;
  /** 지금 파일의 지문. 내용은 들고 있지 않는다 */
  const current = new Map<string, FileMeta>();
  /** 다시 읽을 것 */
  const waiting = new Set<string>();
  let isAllWaiting = true;
  let hasRead = false;
  /** 이름을 바꾸며 고친 파일을 알아볼 때 읽은 내용. 다음 비교에서도 쓰일 것만 남긴다 */
  let texts = new Map<string, FileContent>();

  // 읽기와 기준 바꾸기가 겹치면 옛 결과가 새 결과를 덮을 수 있어 차례로 한다
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = (work: () => Promise<void>): Promise<void> => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };

  const set = (next: ChangeState) => {
    // 글자를 칠 때마다 저장해도 목록이 그대로면 화면을 다시 그리지 않는다
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    for (const listener of listeners) listener();
  };

  const readAll = async (paths: readonly string[]) => {
    const left = [...paths];
    const worker = async () => {
      for (let path = left.pop(); path !== undefined; path = left.pop()) {
        const content = await host.read(path);
        if (content === null) current.delete(path);
        else current.set(path, metaOf(path, content, tools));
      }
    };
    await Promise.all(Array.from({ length: READ_AT_ONCE }, worker));
  };

  const readWaiting = async () => {
    const [isAll, paths] = [isAllWaiting, [...waiting]];
    if (!isAll && paths.length === 0) return;
    isAllWaiting = false;
    waiting.clear();
    try {
      const known = paths.filter((path) => current.has(path));
      await readAll(known);
      // 아는 파일의 내용만 바뀌었으면 목록을 볼 필요가 없다. 폴더째 생기거나 사라지면 목록으로 알아낸다
      if (!isAll && known.length === paths.length && known.every((path) => current.has(path))) return;
      const listed = new Set(await host.list());
      for (const path of current.keys()) if (!listed.has(path)) current.delete(path);
      await readAll([...listed].filter((path) => isAll || !current.has(path)));
    } catch (error) {
      isAllWaiting ||= isAll;
      for (const path of paths) waiting.add(path);
      throw error;
    }
  };

  const compare = async (): Promise<FileDiffEntry[]> => {
    // 아직 읽지 않았으면 모두 지워진 것처럼 보인다
    if (!baseline || !hasRead) return [];
    const now = Object.fromEntries(current);
    const gone = Object.values(baseline).filter((meta) => meta.kind === 'text' && !current.has(meta.path));
    const born = [...current.values()].filter((meta) => meta.kind === 'text' && !baseline![meta.path]);
    const needed = new Map<string, FileContent>();
    // 많이 바뀐 때는 비교기도 비슷한 파일을 찾지 않는다
    if (gone.length > 0 && born.length > 0 && gone.length * born.length <= 10_000) {
      const missing = gone.filter((meta) => !texts.has(meta.hash));
      // 저장소에 내용이 없으면 이름 변경 대신 삭제와 추가로 보인다
      const saved = await checkpoints.files(state.baselineId!, missing.map((meta) => meta.path)).catch(() => []);
      for (const file of saved) texts.set(baseline[file.path]!.hash, file.content);
      for (const meta of born) {
        const content = texts.has(meta.hash) ? null : await host.read(meta.path).catch(() => null);
        if (content !== null) texts.set(meta.hash, content);
      }
      for (const { hash } of [...gone, ...born]) if (texts.has(hash)) needed.set(hash, texts.get(hash)!);
    }
    texts = needed;
    // 내용이 없는 파일은 빈 바이트로 알려 비슷한지 보지 않게 한다
    return diffWorkspace(baseline, now, (meta) => texts.get(meta.hash) ?? new Uint8Array());
  };

  const update = async () => {
    try {
      await readWaiting();
      hasRead = true;
      set({ ...state, changes: await compare(), isReady: true, error: null });
    } catch (error) {
      set({ ...state, error: error instanceof Error ? error.message : String(error) });
    }
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh(paths) {
      if (paths) for (const path of paths) waiting.add(normalizePath(path));
      else isAllWaiting = true;
      return inTurn(update);
    },
    setBaseline: (id) =>
      inTurn(async () => {
        baseline = id === null ? null : (await checkpoints.get(id)).files;
        state = { ...state, baselineId: id };
        const changes = await compare();
        state = { ...state, changes };
        for (const listener of listeners) listener();
      }),
  };
}
