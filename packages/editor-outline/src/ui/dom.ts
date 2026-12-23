import type { NodeId } from '../core';

/** 입력칸 안에서 캐럿이 몇 번째 글자에 있는지 */
export function caretOffsetIn(element: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return 0;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.endContainer)) return 0;
  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEnd(range.endContainer, range.endOffset);
  return before.toString().length;
}

export function placeCaret(element: HTMLElement, offset: number): void {
  const selection = window.getSelection();
  if (!selection) return;
  const text = element.firstChild;
  if (text) selection.collapse(text, Math.min(offset, text.textContent?.length ?? 0));
  else selection.collapse(element, 0);
}

export const rowIdOf = (element: Element | null): NodeId | null =>
  element?.closest<HTMLElement>('[data-row-id]')?.dataset.rowId ?? null;

/** 메뉴·확인 창처럼 편집 화면 밖에 그려지지만 편집 화면의 것인지 */
export const isOverlay = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('[data-outline-overlay], [data-base-ui-portal]') !== null;

export const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea'));

/** 운영체제에서 끌고 들어온 파일인지 (불릿을 끄는 것과 구분한다) */
export const hasFiles = (data: DataTransfer): boolean => data.types.includes('Files');

/** 붙여 넣은 것에서 파일을 꺼낸다. 화면 캡처는 items 에만 들어올 때가 있다. */
export function filesIn(data: DataTransfer): File[] {
  if (data.files.length > 0) return Array.from(data.files);
  return Array.from(data.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
}
