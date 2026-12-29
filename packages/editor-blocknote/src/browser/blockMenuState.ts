import { useEffect, useState } from 'react';
import type { DocumentEditor } from '../common/DocumentEditor';

const EMPTY: readonly string[] = [];
const selections = new WeakMap<DocumentEditor, readonly string[]>();
const listeners = new WeakMap<DocumentEditor, Set<() => void>>();

/** 열, 탭, 동기화 원본의 틀. 다른 블록과 달리 `.bn-block-outer` 없이 자기 요소에 블록 id가 붙는다 */
export const FRAME = ':is(.dd-columns, .dd-doc-tabs, .dd-synced-source)';
/** 블록과 틀의 요소 */
export const BLOCK = `:is(.bn-block-outer, .dd-columns, .dd-doc-tabs, .dd-synced-source)[data-id]`;

export const blockElement = (dom: HTMLElement, id: string) => dom.querySelector<HTMLElement>(`${BLOCK}[data-id="${CSS.escape(id)}"]`);

/** 블록 메뉴가 열려 있는 동안 대상 블록 DOM에 `data-menu-open="true"`를 유지해 전체 행 강조를 연동한다 */
export function useBlockMenuHighlight(editor: DocumentEditor, blockId: string | null): void {
  useEffect(() => {
    if (!blockId) return;
    const dom = editor.domElement;
    if (!dom) return;
    const target = blockElement(dom, blockId);
    if (!target) return;
    target.dataset.menuOpen = 'true';
    return () => {
      delete target.dataset.menuOpen;
    };
  }, [editor, blockId]);
}

export function getSelectedBlockIds(editor: DocumentEditor): readonly string[] {
  return selections.get(editor) ?? EMPTY;
}

export function setSelectedBlockIds(editor: DocumentEditor, ids: readonly string[]): void {
  const prev = getSelectedBlockIds(editor);
  if (prev.length === ids.length && prev.every((id, index) => id === ids[index])) return;
  if (ids.length === 0) selections.delete(editor);
  else selections.set(editor, ids);
  syncSelectedBlockAttributes(editor.domElement, ids);
  listeners.get(editor)?.forEach((notify) => notify());
}

export function clearSelectedBlockIds(editor: DocumentEditor): void {
  setSelectedBlockIds(editor, EMPTY);
}

export function watchSelectedBlockIds(editor: DocumentEditor, listener: () => void): () => void {
  let set = listeners.get(editor);
  if (!set) listeners.set(editor, (set = new Set()));
  set.add(listener);
  return () => void set.delete(listener);
}

export function useSelectedBlockIds(editor: DocumentEditor): readonly string[] {
  const [ids, setIds] = useState<readonly string[]>(() => getSelectedBlockIds(editor));
  useEffect(() => {
    const update = () => setIds(getSelectedBlockIds(editor));
    update();
    return watchSelectedBlockIds(editor, update);
  }, [editor]);
  return ids;
}

export function syncSelectedBlockAttributes(dom: HTMLElement | undefined, ids: readonly string[]): void {
  if (!dom) return;
  const wanted = new Set(ids);
  for (const el of dom.querySelectorAll<HTMLElement>('[data-block-selected="true"]')) {
    const id = el.dataset.id;
    if (!id || !wanted.has(id)) delete el.dataset.blockSelected;
  }
  for (const id of wanted) {
    const el = blockElement(dom, id);
    if (el) el.dataset.blockSelected = 'true';
  }
}

/** 중첩 선택에서 부모와 자식이 함께 잡혔을 때 최상위 블록 id만 남긴다 */
export function topmostBlockIds(editor: DocumentEditor, ids: readonly string[]): string[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    let parent = editor.getParentBlock(id);
    while (parent) {
      if (set.has(parent.id)) return false;
      parent = editor.getParentBlock(parent.id);
    }
    return true;
  });
}

/** 이 블록이나 이 블록을 담은 것을 골라 두었는지 */
export function isSelected(editor: DocumentEditor, blockId: string, selected: readonly string[]): boolean {
  if (selected.length === 0) return false;
  for (let id: string | undefined = blockId; id; id = editor.getParentBlock(id)?.id) {
    if (selected.includes(id)) return true;
  }
  return false;
}

/** 블록 메뉴가 다룰 블록. 여러 블록이나 틀을 골라 두고 그 안에서 열었으면 고른 것 모두, 아니면 그 블록 하나 */
export const menuTargets = (editor: DocumentEditor, blockId: string, selected: readonly string[]): string[] =>
  isSelected(editor, blockId, selected) ? topmostBlockIds(editor, selected) : [blockId];
