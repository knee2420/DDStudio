import type { Anchor, Mark, Piece } from 'contracts';

export const plain = (text: string): string => text.replace(/[\s\u200b]+/g, '').normalize('NFKC').toLowerCase();
export const quoteOf = (pieces: readonly Piece[]): string => pieces.map((piece) => piece.text).join(' ');

/** 조각들의 자리를 하나로. 쪽이면 네모를 모으고, 글이면 처음부터 끝까지 */
export function joinAnchors(pieces: readonly Piece[]): Anchor {
  const anchors = pieces.map((piece) => piece.anchor);
  const [first] = anchors;
  if (first?.kind === 'page') return { kind: 'page', parts: anchors.flatMap((anchor) => (anchor.kind === 'page' ? anchor.parts : [])) };
  if (first?.kind === 'text') {
    const spans = anchors.flatMap((anchor) => (anchor.kind === 'text' ? [anchor] : []));
    return { kind: 'text', start: Math.min(...spans.map((span) => span.start)), end: Math.max(...spans.map((span) => span.end)) };
  }
  if (!first) throw new Error('조각이 있어야 자리를 정할 수 있습니다');
  return first;
}

/** 짚은 글이 지금도 거기 있는지 본다. 달라진 것이 없으면 받은 객체를 그대로 준다 */
export function placeMark(mark: Mark, pieces: readonly Piece[], allRead: boolean): Mark {
  // 사람이 끌어서 짚은 것은 조각과 이어져 있지 않다
  if (mark.pieceIds.length === 0) {
    const found = pieces.some((piece) => plain(piece.text).includes(plain(mark.quote)) || plain(mark.quote).includes(plain(piece.text)));
    const state = found ? 'placed' : allRead ? 'lost' : mark.state;
    return state === mark.state ? mark : { ...mark, state };
  }
  const own = mark.pieceIds.flatMap((id) => pieces.find((piece) => piece.pieceId === id) ?? []);
  const isWhole = own.length === mark.pieceIds.length;
  if (isWhole && plain(quoteOf(own)) === plain(mark.quote)) {
    const anchor = joinAnchors(own);
    return mark.state === 'placed' && JSON.stringify(anchor) === JSON.stringify(mark.anchor) ? mark : { ...mark, anchor, state: 'placed' };
  }
  // 앞에 글이 더해져 번호가 밀렸을 수 있다. 같은 글이 이어진 곳을 찾는다
  for (let start = 0; start + mark.pieceIds.length <= pieces.length; start += 1) {
    const candidate = pieces.slice(start, start + mark.pieceIds.length);
    if (plain(quoteOf(candidate)) === plain(mark.quote)) return { ...mark, pieceIds: candidate.map((piece) => piece.pieceId), anchor: joinAnchors(candidate), state: 'placed' };
  }
  if (!allRead) return mark;
  const state = isWhole ? 'changed' : 'lost';
  return mark.state === state ? mark : { ...mark, state };
}
