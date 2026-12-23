// 출구 "." : 비교, 결정, 병합, 복원을 하는 엔진. 화면과 Node를 모른다
import { createPatch, diffTools } from './adapter/tools';
import { mergeTexts } from './apply/merge';
import { applyOperations, prepareOperations } from './apply/operations';
import { createChangeTracker, type ChangeTracker } from './checkpoints/changeTracker';
import { createCheckpoints, createMemoryStorage, type Checkpoints } from './checkpoints/checkpoints';
import type { FormatHandler } from './contract/format';
import type { ApplyResult, Checkpoint, CheckpointStorage, FileOperation, MergeResult, PreparedOperations, WorkspaceFile, WorkspaceHost } from './contract/types';
import { binaryFormat } from './formats/binary/index';
import { csvFormat } from './formats/csv/index';
import { jsonFormat } from './formats/json/index';
import { outlineFormat } from './formats/outline/index';
import { documentFormat, textFormat } from './formats/text/index';
import { createFormatRegistry } from './review/registry';
import { createReviewSession, type ReviewOptions, type ReviewSession } from './review/reviewSession';

/** 들어 있는 형식. 앞이 먼저 맡고, 맨 뒤의 text가 남은 것을 모두 맡는다 */
const FORMATS: readonly FormatHandler[] = [binaryFormat, outlineFormat, jsonFormat, csvFormat, documentFormat, textFormat];

export interface VersionControlOptions {
  /** 앱이 더하는 형식. 들어 있는 형식보다 먼저 맡는다 */
  formats?: readonly FormatHandler[];
}

export interface RestoreResult {
  result: ApplyResult;
  /** 복원하기 전의 모습. 여기로 다시 복원하면 되돌릴 수 있다. 같은 모습이 이미 남아 있으면 그 체크포인트다 */
  safety: Checkpoint;
}

export interface VersionControl {
  readonly checkpoints: Checkpoints;
  /** 작업 폴더가 기준 체크포인트에서 무엇이 달라졌는지 계속 알려 준다. 파일 트리의 표시와 바뀐 파일 수에 쓴다 */
  trackChanges(host: WorkspaceHost): ChangeTracker;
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

export function createVersionControl(storage: CheckpointStorage = createMemoryStorage(), options: VersionControlOptions = {}): VersionControl {
  const formats = createFormatRegistry([...(options.formats ?? []), ...FORMATS], diffTools);
  const checkpoints = createCheckpoints(storage, formats, diffTools);
  return {
    checkpoints,
    createPatch,
    trackChanges: (host) => createChangeTracker(host, checkpoints, diffTools),
    apply: applyOperations,
    review: (before, after, options = {}) => createReviewSession(before, after, options, formats, diffTools),
    prepare: (host, operations) => prepareOperations(host, operations, formats, diffTools),
    merge: (path, base, local, external) => mergeTexts(path, base, local, external, formats, diffTools),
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

export { resolveConflict, type ConflictAnswer } from './apply/conflicts';
export { resolveMerge } from './apply/merge';
export type { ChangeState, ChangeTracker } from './checkpoints/changeTracker';
export { createMemoryStorage, type Checkpoints, type CreateCheckpointOptions } from './checkpoints/checkpoints';
export type * from './contract/format';
export type * from './contract/types';
export type { BinaryBody } from './formats/binary/index';
export type { CsvBody, CsvCell, CsvColumn, CsvRow } from './formats/csv/index';
export type { JsonBody, JsonRow } from './formats/json/index';
export type { OutlineBody, OutlineNode, OutlineRow } from './formats/outline/index';
export type { PropertyRow, TextBlock, TextBody, TextRow } from './formats/text/index';
export type { Decision, ReviewOptions, ReviewSession, ReviewState } from './review/reviewSession';
export { countKinds } from './review/workspaceDiff';
