import { toDisposable, type IDisposable } from '../common/lifecycle';

export function listen<K extends keyof WindowEventMap>(target: Window, type: K, listener: (event: WindowEventMap[K]) => void, options?: AddEventListenerOptions): IDisposable;
export function listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, listener: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions): IDisposable;
export function listen(target: EventTarget, type: string, listener: (event: never) => void, options?: AddEventListenerOptions): IDisposable {
  target.addEventListener(type, listener as EventListener, options);
  return toDisposable(() => target.removeEventListener(type, listener as EventListener, options));
}

/** 글을 쓰는 칸에 있는지. 글자 하나짜리 단축키가 끼어들지 않게 한다 */
export const isTextInput = (element: EventTarget | null): boolean =>
  element instanceof HTMLElement && (element.isContentEditable || element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement);

/** 상자 안의 글을 하나로 이은 것. 글자 자리를 다시 화면의 자리로 바꿀 수 있다 */
export interface ElementText {
  text: string;
  range(start: number, end: number): Range;
  /** 화면의 자리가 이은 글에서 몇 번째 글자인지 */
  offsetOf(node: Node, offset: number): number;
}

/**
 * 화면이 그려 넣은 것. 문서의 글이 아니다. 목차에는 제목이 한 번 더 나오고, 다른 문서의 글도 함께 보인다.
 * 빠뜨리면 마킹의 자리가 어긋난다. `test/e2e/shownText.test.ts`가 모든 표기에서 견준다
 */
export const DRAWN = ['.dd-rendered', '.dd-app-embed', '.dd-document-embed', '.dd-callout-head', '.dd-controls', '.dd-media', '.dd-synced-block', '.dd-footnote-reference', '.katex', '.bn-code-block-source-popup-ok-button-wrapper', '[data-content-type="codeBlock"] select'].join(', ');

export function readElementText(root: Element): ElementText {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ALL, (node) => (node instanceof Text ? NodeFilter.FILTER_ACCEPT : node instanceof Element && node.matches(DRAWN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP));
  const nodes: { node: Text; start: number }[] = [];
  let text = '';
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  return {
    text,
    range(start, end) {
      const range = document.createRange();
      const from = nodes.findLast((item) => item.start <= start)!;
      const to = nodes.findLast((item) => item.start < end) ?? from;
      range.setStart(from.node, start - from.start);
      range.setEnd(to.node, Math.min(end - to.start, to.node.length));
      return range;
    },
    offsetOf(node, offset) {
      const own = nodes.find((item) => item.node === node);
      if (own) return own.start + offset;
      // 글이 아닌 것을 가리키면 그 자리 뒤에 처음 나오는 글
      const child = node.childNodes[offset] ?? null;
      const next = nodes.find((item) => (child ? child.contains(item.node) || child.compareDocumentPosition(item.node) & Node.DOCUMENT_POSITION_FOLLOWING : node.compareDocumentPosition(item.node) === Node.DOCUMENT_POSITION_FOLLOWING));
      return next?.start ?? text.length;
    },
  };
}
