export type FileKind = 'text' | 'binary';
export type AuthorType = 'human' | 'agent';

export interface WorkspaceFile {
  path: string;
  kind?: FileKind;
  content: string;
  size?: number;
}

export interface ManifestFileMeta {
  path: string;
  kind: FileKind;
  hash: string;
  size: number;
}

export interface AnnotationEntry {
  target: string; // relative path or outline nodeId
  authorType: AuthorType;
  authorId?: string;
  agentRunId?: string;
  reason?: string;
  timestamp: number;
}

export interface Checkpoint {
  id: string;
  label: string;
  parentId?: string;
  authorType: AuthorType;
  authorId?: string;
  agentRunId?: string;
  createdAt: number;
  files: Record<string, ManifestFileMeta>;
  annotations: AnnotationEntry[];
}

export type FileChangeKind = 'added' | 'modified' | 'deleted' | 'renamed' | 'moved';

export interface FileDiffEntry {
  kind: FileChangeKind;
  path: string;
  oldPath?: string;
  fileKind: FileKind;
  oldHash?: string;
  newHash?: string;
  oldSize?: number;
  newSize?: number;
}

export interface FolderRollup {
  folder: string;
  added: number;
  modified: number;
  deleted: number;
  renamed: number;
  moved: number;
  total: number;
}

export interface WorkspaceDiffStats {
  added: number;
  modified: number;
  deleted: number;
  renamed: number;
  moved: number;
}

export interface WorkspaceDiffResult {
  kind: 'workspace';
  entries: FileDiffEntry[];
  folders: FolderRollup[];
  stats: WorkspaceDiffStats;
}

export interface TextDiffChunk {
  kind: 'equal' | 'added' | 'removed';
  value: string;
  lineCount: number;
}

export interface InlineDiffSpan {
  kind: 'equal' | 'added' | 'removed';
  value: string;
}

export interface TextDiffResult {
  kind: 'text';
  lines: TextDiffChunk[];
  inlineWords: InlineDiffSpan[];
  stats: { addedLines: number; removedLines: number };
}

export interface OutlineNode {
  id: string;
  text: string;
  children?: OutlineNode[];
  nodeType?: string;
  isCompleted?: boolean;
}

export interface OutlineDoc {
  version?: string;
  id?: string;
  title?: string;
  rootNodes: OutlineNode[];
}

export type OutlineChangeTag =
  | 'added'
  | 'removed'
  | 'text_changed'
  | 'moved'
  | 'reparented'
  | 'completed_toggled'
  | 'type_changed'
  | 'tags_changed';

export interface OutlineNodeDiff {
  nodeId: string;
  changes: OutlineChangeTag[];
  oldText?: string;
  newText?: string;
  oldParentId?: string | null;
  newParentId?: string | null;
  oldIndex?: number;
  newIndex?: number;
  oldCompleted?: boolean;
  newCompleted?: boolean;
  addedTags?: string[];
  removedTags?: string[];
}

export interface OutlineDiffResult {
  kind: 'outline';
  entries: OutlineNodeDiff[];
  stats: { added: number; removed: number; modified: number; moved: number };
}

export interface PropertyDiffEntry {
  key: string;
  kind: 'added' | 'removed' | 'changed' | 'type_changed';
  oldValue?: unknown;
  newValue?: unknown;
}

export interface PropertiesDiffResult {
  kind: 'properties';
  entries: PropertyDiffEntry[];
}

export interface JsonDiffEntry {
  type: 'CREATE' | 'CHANGE' | 'REMOVE';
  path: string;
  oldValue?: unknown;
  value?: unknown;
}

export interface JsonDiffResult {
  kind: 'json';
  entries: JsonDiffEntry[];
}

export interface MergeConflictHunk {
  id: string;
  base: string[];
  local: string[];
  external: string[];
}

export interface Merge3Result {
  kind: 'conflict';
  hasConflicts: boolean;
  mergedText: string;
  conflicts: MergeConflictHunk[];
}

export interface RestoreConflict {
  path: string;
  reason: 'modified_since_checkpoint' | 'added_since_checkpoint';
  currentHash: string;
  targetHash?: string;
}

export interface RestorePlan {
  targetCheckpointId: string;
  toWrite: Array<{ path: string; hash: string }>;
  toDelete: string[];
  conflicts: RestoreConflict[];
}
