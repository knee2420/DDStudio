import type { FileContent, FileDiffEntry, FileMeta, WorkspaceHost } from '../contract/types';
import type { Checkpoints } from './checkpoints';
import { compareFiles } from './fileChanges';
import type { WorkspaceIndex } from './workspaceIndex';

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
  /** 파일 감시가 알려 준 경로만 다시 읽는다. 인자가 없으면 모두 살피되, 표시(stamps)가 있으면 달라진 파일만 읽는다. 실패는 던지지 않고 error에 담으며, 다음에 다시 시도한다 */
  refresh(paths?: readonly string[]): Promise<void>;
  /** 무엇과 견줄지. 파일은 다시 읽지 않는다. 없는 체크포인트면 던진다 */
  setBaseline(checkpointId: string | null): Promise<void>;
}

export function createChangeTracker(host: WorkspaceHost, checkpoints: Checkpoints, index: WorkspaceIndex): ChangeTracker {
  let state: ChangeState = { changes: [], baselineId: null, isReady: false, error: null };
  const listeners = new Set<() => void>();
  let baseline: Record<string, FileMeta> | null = null;
  const current = index.files;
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

  const compare = async (): Promise<FileDiffEntry[]> => {
    // 아직 읽지 않았으면 모두 지워진 것처럼 보인다
    if (!baseline || !index.hasRead) return [];
    const compared = await compareFiles(baseline, Object.fromEntries(current), async (metas, from) => {
      const paths = metas.map(({ path }) => path);
      if (from === 'before') return checkpoints.files(state.baselineId!, paths);
      const files = await Promise.all(paths.map(async (path) => ({ path, content: await host.read(path).catch(() => null) })));
      return files.flatMap(({ path, content }) => (content === null ? [] : [{ path, content }]));
    }, texts);
    texts = compared.texts;
    return compared.changes;
  };

  const update = async () => {
    try {
      await index.read();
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
      index.mark(paths);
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
