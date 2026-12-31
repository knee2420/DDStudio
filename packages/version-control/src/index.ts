// 출구 "." : 비교, 결정, 병합, 복원을 하는 엔진. 화면과 Node를 모른다
import { createPatch, diffTools } from './adapter/tools';
import { mergeTexts } from './apply/merge';
import { applyOperations, prepareOperations } from './apply/operations';
import { recoverOperations } from './apply/recover';
import { compareFiles, prepareMerge } from './branch/prepareMerge';
import { createChangeTracker, type ChangeTracker } from './checkpoints/changeTracker';
import { createCheckpoints, createMemoryStorage, type Checkpoints, type CreateCheckpointOptions } from './checkpoints/checkpoints';
import { createDocumentVersions as createDocuments, type DocumentVersions } from './checkpoints/documentVersions';
import type { ReadDocumentBlocks } from './contract/document';
import { summaryOf } from './contract/summary';
import type { FormatHandler } from './contract/format';
import { createWorkspaceIndex, type WorkspaceIndex } from './checkpoints/workspaceIndex';
import type { ApplyResult, CheckpointStorage, CheckpointSummary, DocumentStorage, FileDiffEntry, FileMeta, FileOperation, FolderMove, MergeResult, PreparedMerge, PreparedOperations, RecoverResult, WorkspaceBranch, WorkspaceFile, WorkspaceHost } from './contract/types';
import { binaryFormat } from './formats/binary/index';
import { csvFormat } from './formats/csv/index';
import { jsonFormat } from './formats/json/index';
import { outlineFormat } from './formats/outline/index';
import { documentFormat, textFormat } from './formats/text/index';
import { createFormatRegistry } from './review/registry';
import { createReviewSession, type ReviewOptions, type ReviewSession } from './review/reviewSession';

/** 들어 있는 형식. 앞이 먼저 맡고, 맨 뒤의 text가 남은 것을 모두 맡는다 */
const formatsOf = (readBlocks: ReadDocumentBlocks | undefined): readonly FormatHandler[] => [binaryFormat, outlineFormat, jsonFormat, csvFormat, ...(readBlocks ? [documentFormat(readBlocks)] : []), textFormat];

export interface VersionControlOptions {
  /** 앱이 더하는 형식. 들어 있는 형식보다 먼저 맡는다 */
  formats?: readonly FormatHandler[];
  /** 문서(.md)를 블록으로 나누는 법. 편집기의 것을 그대로 넘긴다. 없으면 문서도 줄마다 견준다 */
  readBlocks?: ReadDocumentBlocks;
}

export interface VersionControl {
  readonly checkpoints: Checkpoints;
  /** 작업 폴더가 기준 체크포인트에서 무엇이 달라졌는지 계속 알려 준다. 파일 트리의 표시와 바뀐 파일 수에 쓴다 */
  trackChanges(host: WorkspaceHost): ChangeTracker;
  /** 지금 파일의 지문. host가 표시(stamps)를 주면 지난번과 달라진 파일만 읽는다. 아래 셋도 이것을 쓴다 */
  scan(host: WorkspaceHost): Promise<ReadonlyMap<string, FileMeta>>;
  /** 지금 모습을 남긴다. 앞 체크포인트(parentId)와 같으면 새로 만들지 않는다 */
  save(host: WorkspaceHost, options: CreateCheckpointOptions): Promise<{ checkpoint: CheckpointSummary; created: boolean }>;
  /** 첫 체크포인트가 오래 걸리지 않게 내용을 미리 담아 둔다 */
  storeAhead(host: WorkspaceHost, signal?: AbortSignal): Promise<void>;
  /** 저장하지 않은 두 파일 묶음을 견준다 */
  review(before: readonly WorkspaceFile[], after: readonly WorkspaceFile[], options?: ReviewOptions): ReviewSession;
  prepare(host: WorkspaceHost, operations: readonly FileOperation[]): Promise<PreparedOperations>;
  apply(host: WorkspaceHost, operations: readonly FileOperation[], folders?: readonly FolderMove[]): Promise<ApplyResult>;
  /** 갈라진 폴더에서 무엇이 달라졌고 어느 폴더를 통째로 옮겼는지 */
  compare(branch: WorkspaceBranch): { files: FileDiffEntry[]; folders: readonly FolderMove[] };
  /** 원본에서 갈라져 따로 고친 폴더를 합칠 일을 정한다. 한쪽이 옮긴 폴더는 다른 쪽이 고친 것도 따라간다 */
  prepareMerge(host: WorkspaceHost, branch: WorkspaceBranch): Promise<PreparedMerge>;
  /** 반영하다 앱이 꺼진 것을 마저 한다. 반영하기 전에 적어 둔 것을 그대로 준다. 이미 다 됐으면 아무것도 하지 않는다 */
  recover(host: WorkspaceHost, operations: readonly FileOperation[], folders?: readonly FolderMove[]): Promise<RecoverResult>;
  /** 그 시점으로 되돌린다. 지금 모습은 남기지 않으므로 부르는 쪽이 먼저 묻는다. paths를 주면 그 파일만 */
  restore(host: WorkspaceHost, checkpointId: string, options?: { paths?: readonly string[] }): Promise<ApplyResult>;
  /** 같은 글(base)에서 따로 고친 두 글을 합친다 */
  merge(path: string, base: string, local: string, external: string): MergeResult;
  createPatch(oldPath: string, path: string, before: string, after: string): string;
}

export function createVersionControl(storage: CheckpointStorage = createMemoryStorage(), options: VersionControlOptions = {}): VersionControl {
  const formats = createFormatRegistry([...(options.formats ?? []), ...formatsOf(options.readBlocks)], diffTools);
  const checkpoints = createCheckpoints(storage, formats, diffTools);
  // 같은 작업 폴더를 저마다 다시 읽지 않게 지문을 함께 쓴다
  const indexes = new WeakMap<WorkspaceHost, WorkspaceIndex>();
  const indexOf = (host: WorkspaceHost): WorkspaceIndex => {
    const index = indexes.get(host) ?? createWorkspaceIndex(host, storage, diffTools);
    indexes.set(host, index);
    return index;
  };
  const scan = async (host: WorkspaceHost): Promise<ReadonlyMap<string, FileMeta>> => {
    const index = indexOf(host);
    index.mark();
    await index.read();
    return new Map(index.files);
  };
  return {
    scan,
    async save(host, options) {
      const files = [...(await scan(host)).values()];
      const all = await checkpoints.summaries();
      const last = options.parentId === undefined ? all.at(-1) : all.find(({ id }) => id === options.parentId);
      if (last && (await checkpoints.isSame(last.id, files))) return { checkpoint: last, created: false };
      return { checkpoint: summaryOf(await checkpoints.createFrom(files, (path) => host.read(path), options)), created: true };
    },
    storeAhead: async (host, signal) => checkpoints.storeContents((await scan(host)).values(), (path) => host.read(path), signal),
    checkpoints,
    createPatch,
    trackChanges: (host) => createChangeTracker(host, checkpoints, indexOf(host)),
    apply: applyOperations,
    compare(branch) {
      const { entries, moves } = compareFiles(branch, diffTools);
      return { files: entries, folders: moves.folders };
    },
    prepareMerge: async (host, branch) => prepareMerge(host, branch, await scan(host), diffTools, (operations) => prepareOperations(host, operations, formats, diffTools)),
    recover: (host, operations, folders = []) => recoverOperations(host, operations, folders, (path, base, local, external) => mergeTexts(path, base, local, external, formats, diffTools).text),
    review: (before, after, options = {}) => createReviewSession(before, after, options, formats, diffTools),
    prepare: (host, operations) => prepareOperations(host, operations, formats, diffTools),
    merge: (path, base, local, external) => mergeTexts(path, base, local, external, formats, diffTools),
    async restore(host, checkpointId, { paths } = {}) {
      const current = await scan(host);
      const wanted = (await checkpoints.get(checkpointId)).files;
      // 내용은 달라진 파일만 읽는다
      const differing = (paths ?? [...new Set([...current.keys(), ...Object.keys(wanted)])]).filter((path) => current.get(path)?.hash !== wanted[path]?.hash);
      const contents = await Promise.all(differing.map(async (path) => ({ path, content: await host.read(path) })));
      const operations = await checkpoints.restoreOperations(checkpointId, contents.filter((file): file is WorkspaceFile => file.content !== null), differing);
      return applyOperations(host, operations);
    },
  };
}

/** 문서 하나하나의 버전. 작업 폴더 전체를 남기는 체크포인트와 서로 모른다 */
export const createDocumentVersions = (storage: DocumentStorage): DocumentVersions => createDocuments(storage, diffTools);

/** 작업 폴더의 파일을 모두 읽는다. 큰 폴더에서는 scan을 쓴다 */
export async function readWorkspace(host: WorkspaceHost): Promise<WorkspaceFile[]> {
  const files = await Promise.all((await host.list()).map(async (path) => ({ path, content: await host.read(path) })));
  return files.filter((file): file is WorkspaceFile => file.content !== null);
}

export { resolveConflict, type ConflictAnswer } from './apply/conflicts';
export { resolveMerge } from './apply/merge';
export type { ChangeState, ChangeTracker } from './checkpoints/changeTracker';
export { createMemoryStorage, type Checkpoints, type CreateCheckpointOptions, type ReadContent } from './checkpoints/checkpoints';
export { createMemoryDocumentStorage, type DocumentVersions, type SaveDocumentOptions, type SavedDocument } from './checkpoints/documentVersions';
export type * from './contract/document';
export type * from './contract/format';
export type * from './contract/types';
export type { BinaryBody } from './formats/binary/index';
export type { CsvBody, CsvCell, CsvColumn, CsvRow } from './formats/csv/index';
export type { JsonBody, JsonRow } from './formats/json/index';
export type { OutlineBody, OutlineNode, OutlineRow } from './formats/outline/index';
export { propertyPanes, textPanes } from './formats/text/index';
export type { PaneLayout, PaneRow, PaneTone, PropertyPaneRow, PropertyRow, TextBlock, TextBody, TextPane, TextRow } from './formats/text/index';
export type { Decision, ReviewOptions, ReviewSession, ReviewState } from './review/reviewSession';
export { countKinds } from './review/workspaceDiff';
/** 두 글을 낱말로 견준다 */
export const compareWords = (before: string, after: string): ReturnType<typeof diffTools.inline> => diffTools.inline(before, after);
