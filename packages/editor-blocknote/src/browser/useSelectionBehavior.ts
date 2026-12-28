import { SideMenuExtension } from '@blocknote/core/extensions';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { useEffect } from 'react';
import type { DocumentEditor } from '../common/DocumentEditor';

/**
 * 마우스 드래그 선택을 부드럽게 유지한다.
 * 1) 본문 안에서 드래그하는 동안 SideMenu의 capture mousemove 측정·재배치를 멈춘다.
 * 2) 본문 바깥 여백(좌우·하단)에서 눌러 끌어도 에디터 안 선택으로 자연스럽게 이어 준다.
 */
export function useSelectionBehavior(editor: DocumentEditor): void {
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    const attach = () => {
      cleanup?.();
      cleanup = bindSelectionBehavior(editor);
    };
    attach();
    const stopMount = editor.onMount(attach);
    return () => {
      stopMount();
      cleanup?.();
    };
  }, [editor]);
}

function bindSelectionBehavior(editor: DocumentEditor): (() => void) | undefined {
  const dom = editor.domElement;
  if (!dom) return undefined;
  const sideMenu = editor.getExtension(SideMenuExtension);

  let releaseSideMenu: (() => void) | null = null;
  const pauseSideMenu = () => {
    if (releaseSideMenu || !sideMenu || sideMenu.menuFrozen) return;
    sideMenu.freezeMenu();
    const state = sideMenu.store.state;
    if (state?.show) sideMenu.store.setState({ ...state, show: false });
    releaseSideMenu = () => {
      releaseSideMenu = null;
      sideMenu.unfreezeMenu({ restoreFocus: false });
    };
  };
  const resumeSideMenu = () => {
    releaseSideMenu?.();
  };

  let stopMarginDrag: (() => void) | null = null;

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    pauseSideMenu();
  };

  const onMouseDown = (event: MouseEvent) => {
    if (event.button !== 0 || event.detail > 1 || event.defaultPrevented) return;
    if (!isMarginTarget(event.target, dom, event.clientX, event.clientY)) return;
    const pos = posFromCoords(editor, dom, event.clientX, event.clientY);
    if (pos === null) return;

    event.preventDefault();
    editor.view.focus();
    pauseSideMenu();

    const { doc, selection } = editor.state;
    const picked = Selection.near(doc.resolve(pos));
    const anchor = event.shiftKey ? selection.anchor : picked.anchor;
    const initial = event.shiftKey ? TextSelection.between(doc.resolve(anchor), picked.$head) : picked;
    editor.view.dispatch(editor.state.tr.setSelection(initial));

    let lastHead = initial.head;
    const finish = () => {
      stopMarginDrag?.();
      stopMarginDrag = null;
      resumeSideMenu();
    };
    const onMove = (moveEvent: MouseEvent) => {
      if ((moveEvent.buttons & 1) === 0) {
        finish();
        return;
      }
      const nextPos = posFromCoords(editor, dom, moveEvent.clientX, moveEvent.clientY);
      if (nextPos === null) return;
      const currentDoc = editor.state.doc;
      const head = Selection.near(currentDoc.resolve(nextPos)).head;
      if (head === lastHead) return;
      lastHead = head;
      const clampedAnchor = Math.min(anchor, currentDoc.content.size);
      const next = TextSelection.between(currentDoc.resolve(clampedAnchor), currentDoc.resolve(head));
      editor.view.dispatch(editor.state.tr.setSelection(next));
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', finish, true);
    window.addEventListener('blur', finish);
    stopMarginDrag = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', finish, true);
      window.removeEventListener('blur', finish);
    };
  };

  dom.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('mousedown', onMouseDown);
  window.addEventListener('pointerup', resumeSideMenu, true);
  window.addEventListener('pointercancel', resumeSideMenu, true);
  window.addEventListener('blur', resumeSideMenu);

  return () => {
    stopMarginDrag?.();
    stopMarginDrag = null;
    dom.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('pointerup', resumeSideMenu, true);
    window.removeEventListener('pointercancel', resumeSideMenu, true);
    window.removeEventListener('blur', resumeSideMenu);
    resumeSideMenu();
  };
}

function isMarginTarget(target: EventTarget | null, dom: HTMLElement, clientX: number, clientY: number): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target === dom) {
    const group = dom.querySelector<HTMLElement>('.bn-block-group');
    if (!group) return false;
    const rect = group.getBoundingClientRect();
    return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
  }
  if (dom.contains(target) || !target.contains(dom)) return false;
  if (target === document.body || target === document.documentElement) return false;
  if (target.querySelectorAll('.bn-editor').length !== 1) return false;
  const rect = target.getBoundingClientRect();
  return clientX < rect.left + target.clientWidth && clientY < rect.top + target.clientHeight;
}

function posFromCoords(editor: DocumentEditor, dom: HTMLElement, clientX: number, clientY: number): number | null {
  const group = dom.querySelector<HTMLElement>('.bn-block-group') ?? dom;
  const rect = group.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const inset = Math.min(4, rect.width / 2);
  const top = clamp(clientY, rect.top + 2, rect.bottom - 2);
  const left = clientY < rect.top ? rect.left + inset : clientY > rect.bottom ? rect.right - inset : clamp(clientX, rect.left + inset, rect.right - inset);
  return editor.view.posAtCoords({ left, top })?.pos ?? null;
}

const clamp = (value: number, min: number, max: number): number => (min > max ? min : Math.min(Math.max(value, min), max));
