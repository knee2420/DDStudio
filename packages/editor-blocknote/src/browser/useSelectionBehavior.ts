import { SideMenuExtension } from '@blocknote/core/extensions';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import { useEffect } from 'react';
import { blocksToMarkdown } from '../common/blockActions';
import type { DocumentEditor } from '../common/DocumentEditor';
import {
  BLOCK,
  clearSelectedBlockIds,
  FRAME,
  getSelectedBlockIds,
  setSelectedBlockIds,
  syncSelectedBlockAttributes,
  topmostBlockIds,
} from './blockMenuState';
import { findOwnInput, KEEP_SELECTION } from '../common/blockHandoff';

const DRAG_THRESHOLD = 4;
const EDITOR = '.bn-editor';
/** 고른 블록에 할 일을 고르는 곳. 눌러도 고른 것을 풀지 않는다 */
const BLOCK_UI = `.dd-side-menu, .bn-side-menu, .bn-menu-dropdown, [${KEEP_SELECTION}]`;

/**
 * 마우스 드래그 선택을 부드럽게 유지하고 노션식 블록 다중 선택을 지원한다.
 * 1) 본문 안에서 드래그하는 동안 SideMenu의 capture mousemove 측정·재배치를 멈춘다.
 * 2) 여백에서 끌면 반투명 마퀴 박스를 띄우고 겹친 블록 전체를 블록 단위로 선택한다.
 * 3) 여백에서 짧게 누르면 기존처럼 가장 가까운 본문 위치로 커서를 옮긴다.
 */
export function useSelectionBehavior(editor: DocumentEditor): void {
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    const attach = () => {
      cleanup?.();
      cleanup = bindSelectionBehavior(editor);
      syncSelectedBlockAttributes(editor.domElement, getSelectedBlockIds(editor));
    };
    attach();
    const stopMount = editor.onMount(attach);
    return () => {
      stopMount();
      clearSelectedBlockIds(editor);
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
  let marqueeEl: HTMLDivElement | null = null;
  const removeMarquee = () => {
    marqueeEl?.remove();
    marqueeEl = null;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(BLOCK_UI)) return;
    if (getSelectedBlockIds(editor).length > 0) clearSelectedBlockIds(editor);
    const place = findOwnInput(target, dom);
    if (place) handOver(editor, place);
    pauseSideMenu();
  };

  const onMouseDown = (event: MouseEvent) => {
    if (event.button !== 0 || event.detail > 1 || event.defaultPrevented) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(`${BLOCK_UI}, .app-selection-bar`)) return;
    if (!isMarginTarget(event.target, dom, event.clientX, event.clientY)) return;

    event.preventDefault();
    clearSelectedBlockIds(editor);
    pauseSideMenu();

    const startX = event.clientX;
    const startY = event.clientY;
    let isMarquee = false;

    const finish = () => {
      stopMarginDrag?.();
      stopMarginDrag = null;
      removeMarquee();
      if (!isMarquee) {
        const pos = posFromCoords(editor, dom, startX, startY);
        if (pos !== null) {
          editor.view.focus();
          const { doc, selection } = editor.state;
          const picked = Selection.near(doc.resolve(pos));
          const next = event.shiftKey ? TextSelection.between(doc.resolve(selection.anchor), picked.$head) : picked;
          editor.view.dispatch(editor.state.tr.setSelection(next));
        }
      } else if (getSelectedBlockIds(editor).length > 0) {
        window.getSelection()?.removeAllRanges();
        editor.view.focus();
        const anchor = editor.state.selection.anchor;
        editor.view.dispatch(editor.state.tr.setSelection(Selection.near(editor.state.doc.resolve(anchor))));
      }
      resumeSideMenu();
    };

    const onMove = (moveEvent: MouseEvent) => {
      if ((moveEvent.buttons & 1) === 0) {
        finish();
        return;
      }
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!isMarquee && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!isMarquee) {
        isMarquee = true;
        window.getSelection()?.removeAllRanges();
        marqueeEl = document.createElement('div');
        marqueeEl.className = 'dd-editor-marquee';
        document.body.appendChild(marqueeEl);
      }

      const left = Math.min(startX, moveEvent.clientX);
      const top = Math.min(startY, moveEvent.clientY);
      const right = Math.max(startX, moveEvent.clientX);
      const bottom = Math.max(startY, moveEvent.clientY);
      if (marqueeEl) {
        marqueeEl.style.left = `${left}px`;
        marqueeEl.style.top = `${top}px`;
        marqueeEl.style.width = `${right - left}px`;
        marqueeEl.style.height = `${bottom - top}px`;
      }
      window.getSelection()?.removeAllRanges();
      setSelectedBlockIds(editor, blocksInMarquee(dom, { left, top, right, bottom }));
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

  const onKeyDown = (event: KeyboardEvent) => {
    if (findOwnInput(event.target, dom)) return;
    const selectedIds = getSelectedBlockIds(editor);
    if (selectedIds.length === 0) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      clearSelectedBlockIds(editor);
      return;
    }

    const topIds = topmostBlockIds(editor, selectedIds);
    if (topIds.length === 0) return;

    if ((event.key === 'Backspace' || event.key === 'Delete') && editor.isEditable) {
      event.preventDefault();
      event.stopPropagation();
      editor.removeBlocks(topIds);
      clearSelectedBlockIds(editor);
    }
  };

  // 저장하는 표기 그대로 담는다. 열, 탭, 콜아웃처럼 우리 블록도 붙여 넣으면 그대로 돌아온다
  const onCopy = (event: ClipboardEvent) => {
    if (findOwnInput(event.target, dom)) return;
    const topIds = topmostBlockIds(editor, getSelectedBlockIds(editor));
    if (topIds.length === 0 || !event.clipboardData) return;
    event.preventDefault();
    event.stopPropagation();
    event.clipboardData.setData('text/plain', blocksToMarkdown(editor, topIds));
    if (event.type === 'cut' && editor.isEditable) {
      editor.removeBlocks(topIds);
      clearSelectedBlockIds(editor);
    }
  };

  const onDocumentMouseDown = (event: MouseEvent) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target && !dom.contains(target) && !target.closest(BLOCK_UI) && !isMarginTarget(target, dom, event.clientX, event.clientY)) {
      if (getSelectedBlockIds(editor).length > 0) clearSelectedBlockIds(editor);
    }
  };

  dom.addEventListener('pointerdown', onPointerDown);
  dom.addEventListener('keydown', onKeyDown, true);
  dom.addEventListener('copy', onCopy, true);
  dom.addEventListener('cut', onCopy, true);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mousedown', onDocumentMouseDown);
  window.addEventListener('pointerup', resumeSideMenu, true);
  window.addEventListener('pointercancel', resumeSideMenu, true);
  window.addEventListener('blur', resumeSideMenu);

  return () => {
    stopMarginDrag?.();
    stopMarginDrag = null;
    removeMarquee();
    dom.removeEventListener('pointerdown', onPointerDown);
    dom.removeEventListener('keydown', onKeyDown, true);
    dom.removeEventListener('copy', onCopy, true);
    dom.removeEventListener('cut', onCopy, true);
    document.removeEventListener('mousedown', onMouseDown);
    document.removeEventListener('mousedown', onDocumentMouseDown);
    window.removeEventListener('pointerup', resumeSideMenu, true);
    window.removeEventListener('pointercancel', resumeSideMenu, true);
    window.removeEventListener('blur', resumeSideMenu);
    resumeSideMenu();
  };
}

/**
 * 블록 안을 조작하기 시작하면 편집기의 것을 모두 내려놓는다. 통째로 고른 것이 남으면 Delete가 블록을 지우고,
 * 초점이나 글자 커서가 본문에 남으면 치는 글자가 본문에 들어간다. 안의 화면이 누르기를 막아도 초점은 옮긴다
 */
function handOver({ state, view }: DocumentEditor, place: HTMLElement): void {
  const { selection, tr } = state;
  if (selection instanceof NodeSelection) {
    const near = Selection.findFrom(selection.$to, 1, true) ?? Selection.findFrom(selection.$from, -1, true);
    if (near) view.dispatch(tr.setSelection(near));
  }
  if (!place.contains(document.activeElement)) place.focus({ preventScroll: true });
  const caret = window.getSelection();
  if (caret && !place.contains(caret.anchorNode)) caret.removeAllRanges();
}

function intersectsMarquee(
  rect: DOMRect,
  box: { left: number; top: number; right: number; bottom: number },
  groupRect: DOMRect | undefined,
): boolean {
  if (rect.width === 0 || rect.height === 0) return false;
  if (rect.bottom < box.top || rect.top > box.bottom) return false;
  const inGutterOnly = groupRect !== undefined && (box.right < groupRect.left + 8 || box.left > groupRect.right - 8);
  return inGutterOnly || (rect.right >= box.left && rect.left <= box.right);
}

/** 사각형에 걸친 블록. 사각형은 본문 밖에서만 시작하므로, 열, 탭, 동기화 원본은 안을 보지 않고 틀째 고른다 */
function blocksInMarquee(dom: HTMLElement, box: { left: number; top: number; right: number; bottom: number }): string[] {
  const groupRect = dom.querySelector<HTMLElement>('.bn-block-group')?.getBoundingClientRect();
  const hitIds: string[] = [];
  let frame: HTMLElement | null = null;
  for (const block of dom.querySelectorAll<HTMLElement>(BLOCK)) {
    // 넣은 문서와 동기화 블록은 안에 자기 편집기가 있다. 그 안의 블록은 이 글의 것이 아니다
    if (frame?.contains(block) || block.closest(EDITOR) !== dom) continue;
    const isFrame = block.matches(FRAME);
    if (isFrame) frame = block;
    const content = isFrame
      ? block
      : (block.querySelector<HTMLElement>(':scope > .bn-block > .bn-block-content, :scope > .bn-block > .react-renderer > .bn-block-content') ??
        block.querySelector<HTMLElement>(':scope > .bn-block > .bn-toggle-frame > .bn-toggle-slot > .bn-block-content') ??
        block);
    if (intersectsMarquee(content.getBoundingClientRect(), box, groupRect)) hitIds.push(block.dataset.id!);
  }
  return hitIds;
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
  // 글 안에 넣은 편집기는 그것을 담은 블록 안에서만 여백을 받는다. 바깥 여백은 바깥 편집기의 것이다
  const host = dom.parentElement?.closest(EDITOR) ? dom.parentElement.closest('.bn-block-content') : null;
  if (host && !host.contains(target)) return false;
  // 나란히 놓인 편집기가 여럿이면 누구의 여백인지 알 수 없다
  const others = [...target.querySelectorAll(EDITOR)].filter((other) => other !== dom && !dom.contains(other));
  if (others.length > 0) return false;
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
