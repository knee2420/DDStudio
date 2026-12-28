import type { Target, Uri } from 'contracts';
import { z } from 'zod';
import { baseName } from '../../../../base/common/path';
import type { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import type { NewContextItem } from '../../../services/contextSources/common/contextSources';

const target = (uri: Uri | null, rest: Partial<Target> = {}): Target => ({ uri, sourceId: null, snapshotId: null, anchor: null, label: uri === null ? '자료' : baseName(uri), ...rest });
/** 고칠 수 있는 문서만 「고칠 곳」으로 시작한다. 나머지는 재료 */
const roleOf = (uri: Uri) => (/\.(md|outline)$/i.test(uri) ? 'edit' : 'material');

export const contextOfFile = (uri: Uri, isFolder = false): NewContextItem => ({ kind: isFolder ? 'folder' : 'document', target: target(uri), role: isFolder ? 'material' : roleOf(uri) });
export const contextOfFiles = (items: readonly { id: string; isFolder: boolean }[]): NewContextItem[] => items.map(({ id, isFolder }) => contextOfFile(id, isFolder));

const Dragged = z.array(z.object({ id: z.string(), isFolder: z.boolean() }));
/** 파일 목록에서 끌어 온 것 */
export function contextOfDrag(json: string): NewContextItem[] {
  try {
    return contextOfFiles(Dragged.parse(JSON.parse(json)));
  } catch {
    return [];
  }
}

/** 고른 글이 있으면 그 글, 없으면 지금 문서 */
export function contextOfActive(editors: IEditorService): NewContextItem[] {
  const tab = editors.active.get();
  if (!tab) return [];
  const selection = editors.activeView.get()?.selection();
  const base = target(tab.uri, { sourceId: tab.sourceId });
  const role = tab.uri === null ? 'material' : roleOf(tab.uri);
  if (selection?.text.trim()) return [{ kind: 'selection', target: { ...base, anchor: selection.anchor }, preview: selection.text, role }];
  return [{ kind: tab.uri === null ? 'source' : 'document', target: base, role }];
}
