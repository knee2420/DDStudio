import { contentHash, normalizeRelativePath } from './hash';
import type {
  AnnotationEntry,
  AuthorType,
  Checkpoint,
  ManifestFileMeta,
  RestoreConflict,
  RestorePlan,
  WorkspaceDiffResult,
  WorkspaceFile,
} from './types';
import { diffWorkspaceManifests } from './workspaceDiff';

export interface CreateCheckpointOptions {
  label: string;
  authorType?: AuthorType;
  authorId?: string;
  agentRunId?: string;
  reason?: string;
  annotations?: AnnotationEntry[];
}

export interface SnapshotBlobStore {
  has: (hash: string) => boolean;
  get: (hash: string) => string | undefined;
  set: (hash: string, content: string) => void;
}

export function createMemoryBlobStore(): SnapshotBlobStore {
  const blobs = new Map<string, string>();
  return {
    has: (hash) => blobs.has(hash),
    get: (hash) => blobs.get(hash),
    set: (hash, content) => {
      if (!blobs.has(hash)) blobs.set(hash, content);
    },
  };
}

/**
 * 비-Git Content-Addressable 체크포인트 저장소.
 * 중복 내용은 SHA/FNV 해시 키로 1회만 보관하며, Annotation 사이드카(사람/에이전트 Trace)를 체크포인트마다 묶는다.
 */
export class CheckpointStore {
  private readonly blobs: SnapshotBlobStore;
  private readonly checkpoints: Checkpoint[] = [];
  private seq = 1;

  constructor(blobStore: SnapshotBlobStore = createMemoryBlobStore()) {
    this.blobs = blobStore;
  }

  createCheckpoint(files: WorkspaceFile[], options: CreateCheckpointOptions): Checkpoint {
    const manifest: Record<string, ManifestFileMeta> = {};
    const prev = this.latest();
    const annotations: AnnotationEntry[] = [...(options.annotations ?? [])];
    const now = Date.now();

    for (const file of files) {
      const path = normalizeRelativePath(file.path);
      const hash = contentHash(file.content);
      const kind = file.kind ?? 'text';
      const size = file.size ?? file.content.length;
      this.blobs.set(hash, file.content);
      manifest[path] = { path, kind, hash, size };

      if (options.reason && (!prev || prev.files[path]?.hash !== hash)) {
        annotations.push({
          target: path,
          authorType: options.authorType ?? 'human',
          authorId: options.authorId,
          agentRunId: options.agentRunId,
          reason: options.reason,
          timestamp: now,
        });
      }
    }

    const cp: Checkpoint = {
      id: `cp-${String(this.seq++).padStart(4, '0')}`,
      label: options.label,
      parentId: prev?.id,
      authorType: options.authorType ?? 'human',
      authorId: options.authorId,
      agentRunId: options.agentRunId,
      createdAt: now,
      files: manifest,
      annotations,
    };
    this.checkpoints.push(cp);
    return cp;
  }

  list(): readonly Checkpoint[] {
    return [...this.checkpoints];
  }

  get(id: string): Checkpoint | undefined {
    return this.checkpoints.find((c) => c.id === id);
  }

  latest(): Checkpoint | undefined {
    return this.checkpoints[this.checkpoints.length - 1];
  }

  readBlob(hash: string): string | undefined {
    return this.blobs.get(hash);
  }

  diffCheckpoints(fromId: string, toId: string): WorkspaceDiffResult {
    const from = this.get(fromId);
    const to = this.get(toId);
    if (!from || !to) {
      throw new Error(`Checkpoint not found: ${!from ? fromId : toId}`);
    }
    return diffWorkspaceManifests(from.files, to.files);
  }

  /**
   * 목표 체크포인트로 복원할 때 현재 작업 상태와의 충돌을 사전 검사하고 실행 계획을 반환한다.
   */
  planRestore(targetCheckpointId: string, currentFiles: WorkspaceFile[]): RestorePlan {
    const target = this.get(targetCheckpointId);
    if (!target) {
      throw new Error(`Checkpoint not found: ${targetCheckpointId}`);
    }
    const latest = this.latest();
    const currentMap = new Map<string, string>();
    for (const f of currentFiles) {
      currentMap.set(normalizeRelativePath(f.path), contentHash(f.content));
    }

    const toWrite: Array<{ path: string; hash: string }> = [];
    const toDelete: string[] = [];
    const conflicts: RestoreConflict[] = [];

    for (const [path, meta] of Object.entries(target.files)) {
      const curHash = currentMap.get(path);
      if (curHash !== meta.hash) {
        toWrite.push({ path, hash: meta.hash });
        if (curHash && latest?.files[path] && latest.files[path].hash !== curHash) {
          conflicts.push({
            path,
            reason: 'modified_since_checkpoint',
            currentHash: curHash,
            targetHash: meta.hash,
          });
        }
      }
    }

    for (const [path, curHash] of currentMap) {
      if (!target.files[path]) {
        toDelete.push(path);
        if (!latest?.files[path]) {
          conflicts.push({
            path,
            reason: 'added_since_checkpoint',
            currentHash: curHash,
          });
        }
      }
    }

    return { targetCheckpointId, toWrite, toDelete, conflicts };
  }
}
