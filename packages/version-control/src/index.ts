// 출구 "." : 비교, 결정, 병합, 복원을 하는 엔진. 화면과 Node를 모른다
import { createPatch, diffTools } from './adapter/tools';
import { createCheckpoints, createMemoryStorage, type Checkpoints } from './core/checkpoints';
import { mergeTexts } from './core/merge';
import { applyOperations, prepareOperations } from './core/operations';
import { createReviewSession, type ReviewOptions, type ReviewSession } from './core/reviewSession';
import type { ApplyResult, Checkpoint, CheckpointStorage, FileOperation, MergeResult, PreparedOperations, WorkspaceFile, WorkspaceHost } from './core/types';

export interface RestoreResult {
  result: ApplyResult;
  /** 복원하기 전의 모습. 여기로 다시 복원하면 되돌릴 수 있다. 같은 모습이 이미 남아 있으면 그 체크포인트다 */
  safety: Checkpoint;
}

export interface VersionControl {
  readonly checkpoints: Checkpoints;
  /** 저장하지 않은 두 파일 묶음을 견준다 */
  review(before: readonly WorkspaceFile[], after: readonly WorkspaceFile[], options?: ReviewOptions): ReviewSession;
  prepare(host: WorkspaceHost, operations: readonly FileOperation[]): Promise<PreparedOperations>;
  apply(host: WorkspaceHost, operations: readonly FileOperation[]): Promise<ApplyResult>;
  /** 지금 모습을 먼저 남긴 뒤 그 시점으로 되돌린다. paths를 주면 그 파일만 */
  restore(host: WorkspaceHost, checkpointId: string, options?: { paths?: readonly string[]; safetyLabel?: string }): Promise<RestoreResult>;
  /** 같은 글(base)에서 따로 고친 두 글을 합친다 */
  merge(path: string, base: string, local: string, external: string): MergeResult;
  createPatch(oldPath: string, path: string, before: string, after: string): string;
}

export function createVersionControl(storage: CheckpointStorage = createMemoryStorage()): VersionControl {
  const checkpoints = createCheckpoints(storage, diffTools);
  return {
    checkpoints,
    createPatch,
    apply: applyOperations,
    review: (before, after, options = {}) => createReviewSession(before, after, options, diffTools),
    prepare: (host, operations) => prepareOperations(host, operations, diffTools),
    merge: (path, base, local, external) => mergeTexts(path, base, local, external, diffTools),
    async restore(host, checkpointId, { paths, safetyLabel = '복원 전 자동 저장' } = {}) {
      const current = await readWorkspace(host);
      const operations = await checkpoints.restoreOperations(checkpointId, current, paths);
      const safety = (await checkpoints.find(current)) ?? (await checkpoints.create(current, { label: safetyLabel }));
      return { safety, result: await applyOperations(host, operations) };
    },
  };
}

/** 작업 폴더의 파일을 모두 읽는다 */
export async function readWorkspace(host: WorkspaceHost): Promise<WorkspaceFile[]> {
  const files = await Promise.all((await host.list()).map(async (path) => ({ path, content: await host.read(path) })));
  return files.filter((file): file is WorkspaceFile => file.content !== null);
}

export { createMemoryStorage, type Checkpoints, type CreateCheckpointOptions } from './core/checkpoints';
export { resolveConflict, type ConflictAnswer } from './core/conflicts';
export { isReadable, resolveMerge } from './core/merge';
export type { Decision, ReviewOptions, ReviewSession, ReviewState } from './core/reviewSession';
export type * from './core/types';
export { countKinds } from './core/workspaceDiff';
