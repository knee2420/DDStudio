import type { Uri } from 'contracts';
import { baseName, parentOf } from '../../base/common/path';

export interface WorkspacePath {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** 폴더일 때 하위에 포함된 파일 수 (메모리 색인에서 한 번만 계산) */
  readonly fileCount?: number;
}

export interface WorkspacePathIndex {
  readonly uris: readonly Uri[];
  readonly fileByUri: ReadonlyMap<Uri, WorkspacePath>;
  readonly files: readonly WorkspacePath[];
  /** 상위(얕은 깊이) 폴더가 먼저 오도록 정렬된 폴더 목록 */
  readonly folders: readonly MentionFolder[];
  /** 폴더 URI(끝 `/` 없음) → 하위 파일 수 */
  readonly folderCounts: ReadonlyMap<string, number>;
  /** 최상위 디렉토리 목록 */
  readonly rootFolders: readonly MentionFolder[];
  /** 폴더 URI(끝 `/` 없음) → 해당 폴더 바로 아래의 직속 하위 디렉토리 목록 */
  readonly childFoldersByFolder: ReadonlyMap<string, readonly MentionFolder[]>;
  /** 폴더 URI(끝 `/` 없음) → 해당 폴더 바로 아래의 직속 파일 목록 */
  readonly directFilesByFolder: ReadonlyMap<string, readonly WorkspacePath[]>;
}

export interface MentionFolder extends WorkspacePath {
  readonly fileCount: number;
}

export interface WorkspacePathPriority {
  readonly activeUri: Uri | null;
  readonly tabUris: readonly (Uri | null)[];
  readonly recentUris: readonly Uri[];
}

const depthOf = (path: string): number => path.split('/').length;

/** 파일 목록(및 빈 폴더를 포함한 디렉토리 목록)이 바뀔 때 한 번만 파일·폴더 항목과 폴더별 하위 파일 수를 만든다 */
export function buildWorkspacePathIndex(uris: readonly Uri[], folderUris: readonly Uri[] = []): WorkspacePathIndex {
  const fileByUri = new Map<Uri, WorkspacePath>();
  const files: WorkspacePath[] = [];
  const folderCounts = new Map<string, number>();
  const directBuckets = new Map<string, WorkspacePath[]>();

  for (const uri of uris) {
    const parent = parentOf(uri);
    const entry: WorkspacePath = { id: uri, label: baseName(uri), description: parent };
    fileByUri.set(uri, entry);
    files.push(entry);

    if (parent !== '') {
      let bucket = directBuckets.get(parent);
      if (!bucket) {
        bucket = [];
        directBuckets.set(parent, bucket);
      }
      bucket.push(entry);
    }

    const parts = uri.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const folder = parts.slice(0, i).join('/');
      folderCounts.set(folder, (folderCounts.get(folder) ?? 0) + 1);
    }
  }

  for (const rawFolder of folderUris) {
    const clean = rawFolder.replace(/\/+$/, '');
    if (clean === '') continue;
    const parts = clean.split('/');
    for (let i = 1; i <= parts.length; i += 1) {
      const folder = parts.slice(0, i).join('/');
      if (!folderCounts.has(folder)) folderCounts.set(folder, 0);
    }
  }

  for (const bucket of directBuckets.values()) {
    bucket.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }

  const folders: MentionFolder[] = [...folderCounts.keys()]
    .sort((a, b) => depthOf(a) - depthOf(b))
    .map((folder) => ({
      id: `${folder}/`,
      label: `${baseName(folder)}/`,
      description: parentOf(folder),
      fileCount: folderCounts.get(folder) ?? 0,
    }));

  const rootFolders: MentionFolder[] = [];
  const childFolderBuckets = new Map<string, MentionFolder[]>();
  for (const folder of folders) {
    if (folder.description === '') {
      rootFolders.push(folder);
    } else {
      let bucket = childFolderBuckets.get(folder.description);
      if (!bucket) {
        bucket = [];
        childFolderBuckets.set(folder.description, bucket);
      }
      bucket.push(folder);
    }
  }
  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, undefined, { numeric: true });
  rootFolders.sort(byLabel);
  for (const bucket of childFolderBuckets.values()) bucket.sort(byLabel);

  return { uris, fileByUri, files, folders, folderCounts, rootFolders, childFoldersByFolder: childFolderBuckets, directFilesByFolder: directBuckets };
}

/**
 * `@` 빈 검색어 상태에서 바로 쓰기 좋은 순서로 파일·폴더 후보를 정렬한다.
 * 1. 현재 활성 문서
 * 2. 열려 있는 탭 문서
 * 3. 최근 열어본 문서
 * 4. 상위 폴더
 * 5. 나머지 파일
 */
export function orderWorkspacePaths(index: WorkspacePathIndex, { activeUri, tabUris, recentUris }: WorkspacePathPriority): WorkspacePath[] {
  const ordered: WorkspacePath[] = [];
  const seen = new Set<string>();

  const pushUri = (uri: Uri | null | undefined) => {
    if (!uri || seen.has(uri)) return;
    const entry = index.fileByUri.get(uri);
    if (!entry) return;
    seen.add(uri);
    ordered.push(entry);
  };

  pushUri(activeUri);
  for (const uri of tabUris) pushUri(uri);
  for (const uri of recentUris) pushUri(uri);
  for (const folder of index.folders) ordered.push(folder);
  for (const file of index.files) {
    if (!seen.has(file.id)) ordered.push(file);
  }
  return ordered;
}

/**
 * 고른 리소스(파일 · 폴더 · 외부 자료)에 포함되는 총 항목 수를 중복 없이 센다.
 * 부모·자식 폴더를 겹쳐 골라도 메모리 `uris` 기준으로 중복 카운트하지 않는다.
 */
export function countCoveredFiles(
  index: WorkspacePathIndex,
  items: readonly { kind: string; target: { uri: Uri | null } }[],
): number {
  const selectedFiles = new Set<Uri>();
  const folderPrefixes: string[] = [];
  let outsideCount = 0;

  for (const { kind, target } of items) {
    if (target.uri === null) {
      outsideCount += 1;
    } else if (kind === 'folder') {
      const prefix = target.uri.endsWith('/') ? target.uri : `${target.uri}/`;
      folderPrefixes.push(prefix);
    } else if (index.fileByUri.has(target.uri)) {
      selectedFiles.add(target.uri);
    }
  }

  if (folderPrefixes.length === 0) return selectedFiles.size + outsideCount;

  let covered = 0;
  for (const uri of index.uris) {
    if (selectedFiles.has(uri) || folderPrefixes.some((prefix) => uri.startsWith(prefix))) {
      covered += 1;
    }
  }
  return covered + outsideCount;
}
