import { dirnamePosix } from './hash';
import type { FileDiffEntry, FolderRollup, ManifestFileMeta, WorkspaceDiffResult, WorkspaceDiffStats } from './types';

function addToFolderRollup(map: Map<string, FolderRollup>, path: string, kind: FileDiffEntry['kind']): void {
  let dir = dirnamePosix(path);
  while (true) {
    const key = dir === '' ? '/' : dir;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { folder: key, added: 0, modified: 0, deleted: 0, renamed: 0, moved: 0, total: 0 };
      map.set(key, bucket);
    }
    bucket[kind]++;
    bucket.total++;
    if (dir === '') break;
    dir = dirnamePosix(dir);
  }
}

/**
 * 두 체크포인트 매니페스트(before → after) 간 폴더/파일 트리 Diff를 계산한다.
 * 동일 콘텐츠 해시를 가진 삭제+생성 쌍은 renamed(같은 폴더) 또는 moved(다른 폴더)로 통합한다.
 */
export function diffWorkspaceManifests(
  before: Record<string, ManifestFileMeta>,
  after: Record<string, ManifestFileMeta>,
): WorkspaceDiffResult {
  const removedByHash = new Map<string, ManifestFileMeta[]>();
  const addedList: ManifestFileMeta[] = [];
  const entries: FileDiffEntry[] = [];

  for (const [path, oldMeta] of Object.entries(before)) {
    const newMeta = after[path];
    if (!newMeta) {
      const bucket = removedByHash.get(oldMeta.hash) ?? [];
      bucket.push(oldMeta);
      removedByHash.set(oldMeta.hash, bucket);
    } else if (oldMeta.hash !== newMeta.hash) {
      entries.push({
        kind: 'modified',
        path,
        fileKind: newMeta.kind,
        oldHash: oldMeta.hash,
        newHash: newMeta.hash,
        oldSize: oldMeta.size,
        newSize: newMeta.size,
      });
    }
  }

  for (const [path, newMeta] of Object.entries(after)) {
    if (!before[path]) addedList.push(newMeta);
  }

  // 해시 일치 기준 Rename / Move 판별
  for (const added of addedList) {
    const candidates = removedByHash.get(added.hash);
    if (candidates && candidates.length > 0) {
      const match = candidates.shift()!;
      const sameDir = dirnamePosix(match.path) === dirnamePosix(added.path);
      entries.push({
        kind: sameDir ? 'renamed' : 'moved',
        path: added.path,
        oldPath: match.path,
        fileKind: added.kind,
        oldHash: match.hash,
        newHash: added.hash,
        oldSize: match.size,
        newSize: added.size,
      });
    } else {
      entries.push({
        kind: 'added',
        path: added.path,
        fileKind: added.kind,
        newHash: added.hash,
        newSize: added.size,
      });
    }
  }

  for (const leftovers of removedByHash.values()) {
    for (const del of leftovers) {
      entries.push({
        kind: 'deleted',
        path: del.path,
        fileKind: del.kind,
        oldHash: del.hash,
        oldSize: del.size,
      });
    }
  }

  entries.sort((a, b) => a.path.localeCompare(b.path));

  const folderMap = new Map<string, FolderRollup>();
  const stats: WorkspaceDiffStats = { added: 0, modified: 0, deleted: 0, renamed: 0, moved: 0 };

  for (const e of entries) {
    stats[e.kind]++;
    addToFolderRollup(folderMap, e.path, e.kind);
  }

  const folders = Array.from(folderMap.values()).sort((a, b) => a.folder.localeCompare(b.folder));

  return { kind: 'workspace', entries, folders, stats };
}
