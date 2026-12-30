import type { Region } from '../../contract/types';
import { findQuote } from '../../core/quote';

const lineRects = (range: Range): DOMRect[] => {
  const lines: DOMRect[] = [];
  // 굵은 글씨처럼 나뉜 조각도 한 줄이면 하나로 잇는다
  for (const rect of range.getClientRects()) {
    if (rect.width === 0 || rect.height === 0) continue;
    const last = lines.at(-1);
    const middle = rect.top + rect.height / 2;
    if (!last || middle < last.top || middle > last.bottom) {
      lines.push(rect);
      continue;
    }
    const left = Math.min(last.left, rect.left);
    const top = Math.min(last.top, rect.top);
    lines[lines.length - 1] = new DOMRect(left, top, Math.max(last.right, rect.right) - left, Math.max(last.bottom, rect.bottom) - top);
  }
  return lines;
};

/** 고른 글이나 찾은 글이 차지한 줄마다의 자리. 페이지 크기를 1로 본다 */
export function regionsOf(range: Range, page: Document): Region[] {
  const { scrollWidth: width, scrollHeight: height } = page.documentElement;
  return lineRects(range).map((rect) => ({ x: rect.x / width, y: rect.y / height, width: rect.width / width, height: rect.height / height }));
}

/** 페이지의 글을 한 번 훑어 두고 문장을 여러 번 찾는다 */
export function createQuoteFinder(page: Document) {
  const nodes: { node: Text; start: number }[] = [];
  let text = '';
  const walker = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT, (node) => (node.parentElement?.closest('style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  while (walker.nextNode()) {
    nodes.push({ node: walker.currentNode as Text, start: text.length });
    text += (walker.currentNode as Text).data;
  }
  const at = (offset: number, isEnd: boolean) => {
    const found = nodes.findLast(({ start }) => (isEnd ? start < offset : start <= offset))!;
    return [found.node, offset - found.start] as const;
  };
  return (quote: string): { found: 'exact' | 'close' | 'none'; range: Range | null } => {
    const { matches, closest } = findQuote([text], quote);
    const part = matches[0]?.[0];
    if (!part) return { found: closest ? 'close' : 'none', range: null };
    const range = page.createRange();
    range.setStart(...at(part.start, false));
    range.setEnd(...at(part.end, true));
    return { found: 'exact', range };
  };
}
