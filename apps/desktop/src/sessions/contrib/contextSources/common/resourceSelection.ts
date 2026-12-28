import type { ContextItem, Uri } from 'contracts';
import { baseName, isInside, parentOf } from '../../../../base/common/path';
import type { MentionFolder, WorkspacePath, WorkspacePathIndex } from '../../../common/workspacePathOrder';
import { createContextItem } from '../../../services/contextSources/common/contextSources';

export const ofFolder = (uri: Uri, role: ContextItem['role'] = 'material'): ContextItem =>
  createContextItem({ kind: 'folder', role, target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) } });

export const ofDocument = (uri: Uri, role: ContextItem['role'] = 'material'): ContextItem =>
  createContextItem({ kind: 'document', role, target: { uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) } });

const stripSlash = (folder: MentionFolder): Uri => folder.id.replace(/\/$/, '');

export type FolderCheckState = 'none' | 'partial' | 'full';

export interface SelectionLookup {
  readonly folderItemByUri: ReadonlyMap<Uri, ContextItem>;
  readonly docItemByUri: ReadonlyMap<Uri, ContextItem>;
  readonly coveredCountByFolder: ReadonlyMap<Uri, number>;
  readonly folderStateByUri: ReadonlyMap<Uri, FolderCheckState>;
}

const hasSelectedFolderAncestor = (folderItemByUri: ReadonlyMap<Uri, ContextItem>, uri: Uri): boolean => {
  let cursor = parentOf(uri);
  while (cursor !== '') {
    if (folderItemByUri.has(cursor)) return true;
    cursor = parentOf(cursor);
  }
  return false;
};

/** 현재 선택 목록에서 각 폴더·파일의 체크 상태를 O(1)로 조회할 색인을 만든다 */
export function buildSelectionLookup(items: readonly ContextItem[], pathIndex: WorkspacePathIndex): SelectionLookup {
  const folderItemByUri = new Map<Uri, ContextItem>();
  const docItemByUri = new Map<Uri, ContextItem>();
  for (const item of items) {
    if (item.target.uri === null) continue;
    if (item.kind === 'folder') folderItemByUri.set(item.target.uri, item);
    else if (item.kind === 'document') docItemByUri.set(item.target.uri, item);
  }

  const coveredCountByFolder = new Map<Uri, number>();
  if (folderItemByUri.size > 0 || docItemByUri.size > 0) {
    for (const uri of pathIndex.uris) {
      if (!docItemByUri.has(uri) && !hasSelectedFolderAncestor(folderItemByUri, uri)) continue;
      let cursor = parentOf(uri);
      while (cursor !== '') {
        coveredCountByFolder.set(cursor, (coveredCountByFolder.get(cursor) ?? 0) + 1);
        cursor = parentOf(cursor);
      }
    }
  }

  const folderStateByUri = new Map<Uri, FolderCheckState>();
  const resolveFolderState = (dirUri: Uri): FolderCheckState => {
    const cached = folderStateByUri.get(dirUri);
    if (cached !== undefined) return cached;
    if (folderItemByUri.has(dirUri) || hasSelectedFolderAncestor(folderItemByUri, dirUri)) {
      folderStateByUri.set(dirUri, 'full');
      return 'full';
    }
    const childFolders = pathIndex.childFoldersByFolder.get(dirUri) ?? [];
    const directFiles = pathIndex.directFilesByFolder.get(dirUri) ?? [];
    if (childFolders.length === 0 && directFiles.length === 0) {
      folderStateByUri.set(dirUri, 'none');
      return 'none';
    }
    let hasSelected = false;
    let hasUnselected = false;
    for (const child of childFolders) {
      const childState = resolveFolderState(stripSlash(child));
      if (childState === 'full') hasSelected = true;
      else if (childState === 'partial') {
        hasSelected = true;
        hasUnselected = true;
      } else hasUnselected = true;
    }
    for (const file of directFiles) {
      if (docItemByUri.has(file.id)) hasSelected = true;
      else hasUnselected = true;
    }
    const next: FolderCheckState = hasSelected ? (hasUnselected ? 'partial' : 'full') : 'none';
    folderStateByUri.set(dirUri, next);
    return next;
  };
  for (const folder of pathIndex.folders) resolveFolderState(stripSlash(folder));

  return { folderItemByUri, docItemByUri, coveredCountByFolder, folderStateByUri };
}

export interface DirectorySelection {
  readonly checked: boolean;
  readonly indeterminate: boolean;
  readonly selectedCount: number;
  readonly totalCount: number;
  readonly folderItem: ContextItem | undefined;
  readonly childFolders: readonly MentionFolder[];
  readonly directFiles: readonly WorkspacePath[];
}

/** 디렉토리 하나의 체크/부분선택 상태와 직속 하위 항목을 돌려준다 */
export function getDirectorySelection(
  lookup: SelectionLookup,
  pathIndex: WorkspacePathIndex,
  dirUri: Uri,
): DirectorySelection {
  const totalCount = pathIndex.folderCounts.get(dirUri) ?? 0;
  const selectedCount = lookup.coveredCountByFolder.get(dirUri) ?? 0;
  const folderItem = lookup.folderItemByUri.get(dirUri);
  const state = lookup.folderStateByUri.get(dirUri) ?? (folderItem !== undefined || hasSelectedFolderAncestor(lookup.folderItemByUri, dirUri) ? 'full' : 'none');
  const checked = state === 'full';
  const indeterminate = state === 'partial';
  return {
    checked,
    indeterminate,
    selectedCount,
    totalCount,
    folderItem,
    childFolders: pathIndex.childFoldersByFolder.get(dirUri) ?? [],
    directFiles: pathIndex.directFilesByFolder.get(dirUri) ?? [],
  };
}

/** 파일 하나가 직접 또는 상위 폴더를 통해 선택되어 있는지 확인한다 */
export function isFileSelected(lookup: SelectionLookup, fileUri: Uri): boolean {
  return lookup.docItemByUri.has(fileUri) || hasSelectedFolderAncestor(lookup.folderItemByUri, fileUri);
}

/** 직속 하위 폴더·파일이 모두 선택된 상위 폴더를 하나의 folder 항목으로 접어 올린다 */
function collapseCompletedAncestors(items: ContextItem[], pathIndex: WorkspacePathIndex, startDir: Uri): ContextItem[] {
  let current = items;
  let dir = startDir;
  while (dir !== '') {
    const childFolders = pathIndex.childFoldersByFolder.get(dir) ?? [];
    const directFiles = pathIndex.directFilesByFolder.get(dir) ?? [];
    if (childFolders.length === 0 && directFiles.length === 0) break;

    const folderUris = new Set(current.filter((item) => item.kind === 'folder' && item.target.uri !== null).map((item) => item.target.uri!));
    const docUris = new Set(current.filter((item) => item.kind === 'document' && item.target.uri !== null).map((item) => item.target.uri!));

    const allFoldersSelected = childFolders.every((child) => folderUris.has(stripSlash(child)));
    const allFilesSelected = directFiles.every((file) => docUris.has(file.id));
    if (!allFoldersSelected || !allFilesSelected) break;

    const childFolderUris = new Set(childFolders.map(stripSlash));
    const directFileUris = new Set(directFiles.map((file) => file.id));
    current = [
      ...current.filter((item) => {
        if (item.target.uri === null) return true;
        if (item.kind === 'folder' && (item.target.uri === dir || childFolderUris.has(item.target.uri))) return false;
        if (item.kind === 'document' && directFileUris.has(item.target.uri)) return false;
        return true;
      }),
      ofFolder(dir),
    ];
    dir = parentOf(dir);
  }
  return current;
}

/** 상위 folder 항목이 targetUri를 품고 있을 때, targetUri로 내려가는 경로만 펼쳐 형제 항목으로 분리한다 */
function splitAncestorFolder(
  items: readonly ContextItem[],
  pathIndex: WorkspacePathIndex,
  targetUri: Uri,
  targetIsFolder: boolean,
): ContextItem[] {
  const ancestor = items.find(
    (item) =>
      item.kind === 'folder' &&
      item.target.uri !== null &&
      item.target.uri !== targetUri &&
      isInside(targetUri, item.target.uri),
  );
  if (!ancestor || ancestor.target.uri === null) return [...items];

  const ancestorUri = ancestor.target.uri;
  const relativeParts = targetUri.slice(ancestorUri.length + 1).split('/');
  const stepCount = targetIsFolder ? relativeParts.length : relativeParts.length - 1;

  const added: ContextItem[] = [];
  let cursor = ancestorUri;
  for (let i = 0; i < stepCount; i += 1) {
    const nextDir = `${cursor}/${relativeParts[i]!}`;
    for (const child of pathIndex.childFoldersByFolder.get(cursor) ?? []) {
      const childUri = stripSlash(child);
      if (childUri !== nextDir) added.push(ofFolder(childUri, ancestor.role));
    }
    for (const file of pathIndex.directFilesByFolder.get(cursor) ?? []) {
      added.push(ofDocument(file.id, ancestor.role));
    }
    cursor = nextDir;
  }

  if (!targetIsFolder) {
    for (const child of pathIndex.childFoldersByFolder.get(cursor) ?? []) {
      added.push(ofFolder(stripSlash(child), ancestor.role));
    }
    for (const file of pathIndex.directFilesByFolder.get(cursor) ?? []) {
      if (file.id !== targetUri) added.push(ofDocument(file.id, ancestor.role));
    }
  }

  return [...items.filter((item) => item.id !== ancestor.id), ...added];
}

/** 디렉토리 체크박스를 토글한다. 체크 시 하위 디렉토리·파일 전체가 선택된다 */
export function toggleDirectorySelection(
  items: readonly ContextItem[],
  pathIndex: WorkspacePathIndex,
  dirUri: Uri,
  on: boolean,
): ContextItem[] {
  if (on) {
    const alreadyCovered = items.some(
      (item) => item.kind === 'folder' && item.target.uri !== null && isInside(dirUri, item.target.uri),
    );
    if (alreadyCovered) return [...items];

    const rest = items.filter((item) => item.target.uri === null || !isInside(item.target.uri, dirUri));
    return collapseCompletedAncestors([...rest, ofFolder(dirUri)], pathIndex, parentOf(dirUri));
  }

  const split = splitAncestorFolder(items, pathIndex, dirUri, true);
  return split.filter((item) => item.target.uri === null || !isInside(item.target.uri, dirUri));
}

/** 파일 하나의 체크박스를 토글한다 */
export function toggleFileSelection(
  items: readonly ContextItem[],
  pathIndex: WorkspacePathIndex,
  fileUri: Uri,
  on: boolean,
): ContextItem[] {
  if (on) {
    const alreadyCovered = items.some(
      (item) =>
        item.target.uri !== null &&
        ((item.kind === 'document' && item.target.uri === fileUri) ||
          (item.kind === 'folder' && isInside(fileUri, item.target.uri))),
    );
    if (alreadyCovered) return [...items];
    return collapseCompletedAncestors([...items, ofDocument(fileUri)], pathIndex, parentOf(fileUri));
  }

  const split = splitAncestorFolder(items, pathIndex, fileUri, false);
  return split.filter((item) => !(item.kind === 'document' && item.target.uri === fileUri));
}

/** 디렉토리 트리와 폴더 밖 자료로 표현되지 않는 기타 선택 항목(루트 고정 문서, 선택 영역 등)을 추린다 */
export function getExtraSelectedItems(
  items: readonly ContextItem[],
  pathIndex: WorkspacePathIndex,
): ContextItem[] {
  return items.filter((item) => {
    if (item.kind === 'source') return false;
    if (item.kind === 'folder' && item.target.uri !== null && pathIndex.folderCounts.has(item.target.uri)) return false;
    if (item.kind === 'document' && item.target.uri !== null) {
      const parent = parentOf(item.target.uri);
      if (parent !== '' && pathIndex.fileByUri.has(item.target.uri)) return false;
    }
    return true;
  });
}
