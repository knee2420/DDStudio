import { partsOf, refToken } from '../core/noteText';

/** 한 줄의 DOM. 글자와 자료 칩만 있고, 읽은 글이 저장되는 글과 같다 */
export function readLine(from: Node): string {
  if (from.nodeType === Node.TEXT_NODE) return (from as Text).data.replace(/[\u00a0\n]/g, ' ');
  if (from instanceof HTMLElement && from.dataset.ref !== undefined) return refToken(from.dataset.ref, from.dataset.title!);
  return [...from.childNodes].map(readLine).join('');
}
export function drawLine(line: HTMLElement, text: string): void {
  line.replaceChildren(
    ...partsOf(text).map(({ text: part, ref }) => {
      if (ref === null) return document.createTextNode(part);
      const chip = document.createElement('span');
      chip.className = 'sn-chip';
      chip.contentEditable = 'false';
      chip.dataset.ref = ref;
      chip.dataset.title = part;
      const name = document.createElement('span');
      name.textContent = part;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.dataset.remove = '';
      remove.tabIndex = -1;
      remove.setAttribute('aria-label', `${part} 빼기`);
      remove.textContent = '×';
      chip.append(name, remove);
      return chip;
    }),
  );
}
/** 커서가 저장되는 글의 몇째인지. 이 줄에 없으면 null */
export function caretIn(line: HTMLElement): { start: number; end: number } | null {
  const selection = getSelection();
  if (!selection || selection.rangeCount === 0 || !line.contains(selection.anchorNode)) return null;
  const { startContainer, startOffset, endContainer, endOffset } = selection.getRangeAt(0);
  const lengthTo = (node: Node, offset: number) => {
    const range = document.createRange();
    range.selectNodeContents(line);
    range.setEnd(node, offset);
    return readLine(range.cloneContents()).length;
  };
  return { start: lengthTo(startContainer, startOffset), end: lengthTo(endContainer, endOffset) };
}
export function setCaret(line: HTMLElement, offset: number): void {
  line.focus();
  const range = document.createRange();
  range.selectNodeContents(line);
  range.collapse(false);
  let left = offset;
  for (const child of line.childNodes) {
    const { length } = readLine(child);
    if (left <= length && child.nodeType === Node.TEXT_NODE) {
      range.setStart(child, left);
      range.collapse(true);
      break;
    }
    if (left <= 0) {
      range.setStartBefore(child);
      range.collapse(true);
      break;
    }
    left -= length;
  }
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
}
