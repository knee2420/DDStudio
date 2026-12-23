import { computeJsonDiff } from './adapter/jsonDiffAdapter';
import { computeMerge3 } from './adapter/merge3Adapter';
import { computeTextDiff, createUnifiedPatch, type TextDiffOptions } from './adapter/textDiffAdapter';
import { CheckpointStore, createMemoryBlobStore, type CreateCheckpointOptions, type SnapshotBlobStore } from './core/checkpoint';
import { diffFrontmatter, diffProperties, parseSimpleFrontmatter } from './core/frontmatterDiff';
import { contentHash, dirnamePosix, normalizeRelativePath } from './core/hash';
import { diffOutlineDocs } from './core/outlineDiff';
import type {
  AnnotationEntry,
  AuthorType,
  Checkpoint,
  FileChangeKind,
  FileDiffEntry,
  FileKind,
  FolderRollup,
  InlineDiffSpan,
  JsonDiffEntry,
  JsonDiffResult,
  ManifestFileMeta,
  Merge3Result,
  MergeConflictHunk,
  OutlineChangeTag,
  OutlineDiffResult,
  OutlineDoc,
  OutlineNode,
  OutlineNodeDiff,
  PropertiesDiffResult,
  PropertyDiffEntry,
  RestoreConflict,
  RestorePlan,
  TextDiffChunk,
  TextDiffResult,
  WorkspaceDiffResult,
  WorkspaceDiffStats,
  WorkspaceFile,
} from './core/types';
import { diffWorkspaceManifests } from './core/workspaceDiff';

export interface VersionControlEngine {
  readonly checkpoints: CheckpointStore;
  diffText: (before: string, after: string, options?: TextDiffOptions) => TextDiffResult;
  createPatch: (path: string, before: string, after: string) => string;
  diffWorkspace: (before: Record<string, ManifestFileMeta>, after: Record<string, ManifestFileMeta>) => WorkspaceDiffResult;
  diffOutline: (before: OutlineDoc, after: OutlineDoc) => OutlineDiffResult;
  diffFrontmatter: (beforeMarkdown: string, afterMarkdown: string) => PropertiesDiffResult;
  diffProperties: (before: Record<string, unknown>, after: Record<string, unknown>) => PropertiesDiffResult;
  diffJson: (before: Record<string, unknown> | unknown[], after: Record<string, unknown> | unknown[]) => JsonDiffResult;
  merge3: (local: string, base: string, external: string) => Merge3Result;
}

export function createVersionControl(blobStore?: SnapshotBlobStore): VersionControlEngine {
  return {
    checkpoints: new CheckpointStore(blobStore),
    diffText: computeTextDiff,
    createPatch: createUnifiedPatch,
    diffWorkspace: diffWorkspaceManifests,
    diffOutline: diffOutlineDocs,
    diffFrontmatter,
    diffProperties,
    diffJson: computeJsonDiff,
    merge3: computeMerge3,
  };
}

export {
  CheckpointStore,
  computeJsonDiff,
  computeMerge3,
  computeTextDiff,
  contentHash,
  createMemoryBlobStore,
  createUnifiedPatch,
  diffFrontmatter,
  diffOutlineDocs,
  diffProperties,
  diffWorkspaceManifests,
  dirnamePosix,
  normalizeRelativePath,
  parseSimpleFrontmatter,
  type AnnotationEntry,
  type AuthorType,
  type Checkpoint,
  type CreateCheckpointOptions,
  type FileChangeKind,
  type FileDiffEntry,
  type FileKind,
  type FolderRollup,
  type InlineDiffSpan,
  type JsonDiffEntry,
  type JsonDiffResult,
  type ManifestFileMeta,
  type Merge3Result,
  type MergeConflictHunk,
  type OutlineChangeTag,
  type OutlineDiffResult,
  type OutlineDoc,
  type OutlineNode,
  type OutlineNodeDiff,
  type PropertiesDiffResult,
  type PropertyDiffEntry,
  type RestoreConflict,
  type RestorePlan,
  type SnapshotBlobStore,
  type TextDiffChunk,
  type TextDiffOptions,
  type TextDiffResult,
  type WorkspaceDiffResult,
  type WorkspaceDiffStats,
  type WorkspaceFile,
};
