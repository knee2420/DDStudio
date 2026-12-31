import type { Uri } from 'contracts';
import { baseName, joinPath } from '../../../../base/common/path';
import type { VersionChange } from './versions';

export interface ChangeNode {
  id: string;
  label: string;
  /** 파일이면 바뀐 것, 폴더면 null */
  change: VersionChange | null;
  /** 이 아래의 바뀐 파일. 파일이면 자기 하나 */
  changes: readonly VersionChange[];
}
export interface ChangeTree {
  children: ReadonlyMap<string | null, readonly ChangeNode[]>;
  nodes: ReadonlyMap<string, ChangeNode>;
  /** 맨 위부터 바로 위 폴더까지 */
  ancestors: ReadonlyMap<string, readonly string[]>;
  folders: readonly string[];
}

/** 지운 파일과 같은 이름의 폴더가 새로 생겨도 겹치지 않게 한다 */
const folderId = (path: Uri) => `${path}/`;

interface Folder {
  path: Uri;
  folders: Map<string, Folder>;
  files: VersionChange[];
}

/** 바뀐 파일만으로 만든 트리. 지운 파일도 줄이 있고, 하나로만 이어지는 폴더는 `apps/desktop`처럼 한 줄로 잇는다 */
export function buildChangeTree(changes: readonly VersionChange[]): ChangeTree {
  const root: Folder = { path: '', folders: new Map(), files: [] };
  for (const change of changes) {
    let folder = root;
    for (const name of change.uri.split('/').slice(0, -1)) {
      let next = folder.folders.get(name);
      if (!next) folder.folders.set(name, (next = { path: joinPath(folder.path, name), folders: new Map(), files: [] }));
      folder = next;
    }
    folder.files.push(change);
  }

  const children = new Map<string | null, readonly ChangeNode[]>();
  const nodes = new Map<string, ChangeNode>();
  const ancestors = new Map<string, readonly string[]>();
  const folders: string[] = [];
  const byName = (a: ChangeNode, b: ChangeNode) => a.label.localeCompare(b.label, 'ko', { numeric: true });
  const read = (folder: Folder, id: string | null, above: readonly string[]): readonly VersionChange[] => {
    const inside = [...folder.folders].map(([name, start]): ChangeNode => {
      let [label, last] = [name, start];
      while (last.files.length === 0 && last.folders.size === 1) {
        const [[nextName, next]] = last.folders as unknown as [[string, Folder]];
        [label, last] = [`${label}/${nextName}`, next];
      }
      const childId = folderId(last.path);
      folders.push(childId);
      return { id: childId, label, change: null, changes: read(last, childId, [...above, childId]) };
    });
    const files = folder.files.map((change): ChangeNode => ({ id: change.uri, label: baseName(change.uri), change, changes: [change] }));
    const all = [...inside.sort(byName), ...files.sort(byName)];
    for (const node of all) {
      nodes.set(node.id, node);
      ancestors.set(node.id, above);
    }
    children.set(id, all);
    return all.flatMap((node) => node.changes);
  };
  read(root, null, []);
  return { children, nodes, ancestors, folders };
}

/** 되돌리거나 견줄 때 함께 보아야 할 자리. 옮긴 파일은 옛 자리까지 */
export const placesOf = (changes: readonly VersionChange[]): Uri[] => [...new Set(changes.flatMap(({ uri, oldUri }) => (oldUri === null ? [uri] : [uri, oldUri])))];
