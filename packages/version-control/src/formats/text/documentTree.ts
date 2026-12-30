import type { DocumentBlock } from '../../contract/document';
import { makeBlock, splitLines, type BlockLook, type RawBlock, type RawLine } from './lines';

/** 견줄 덩어리. 안의 블록마다 정할 수 있으면 여는 줄, 안의 블록, 닫는 줄로도 나뉘어 있다 */
export interface TreeBlock extends RawBlock {
  inside?: { open: RawBlock; children: TreeBlock[]; close: RawBlock | null };
}

interface Piece {
  /** 줄 번호. 0부터 세고 to는 다음 줄 */
  from: number;
  to: number;
  index: number | null;
}

const isBlank = (line: RawLine) => line.text.trim() === '';
/** 어느 블록에도 들지 않은 글. 견줄 때 빠지면 되돌린 글에서 사라진다 */
const REST: BlockLook = { kind: 'text' };

/** 넘겨받은 블록을 줄 단위의 나무로 만든다. 모든 줄이 어느 덩어리나 그 뒤의 빈 줄에 꼭 한 번 들어간다 */
export function documentTree(text: string, blocks: readonly DocumentBlock[]): { lead: RawLine[]; blocks: TreeBlock[] } {
  const lines = splitLines(text);
  const starts: number[] = [];
  let length = 0;
  for (const line of lines) {
    starts.push(length);
    length += line.text.length + line.end.length;
  }
  const lineAt = (offset: number) => {
    let [low, high] = [0, starts.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  const childrenOf = new Map<number | null, number[]>();
  blocks.forEach(({ parent }, index) => childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), index]));

  const skipBlank = (from: number, to: number) => {
    let at = from;
    while (at < to && isBlank(lines[at]!)) at += 1;
    return at;
  };
  const trimEnd = (from: number, to: number) => {
    let at = to;
    while (at > from && isBlank(lines[at - 1]!)) at -= 1;
    return at;
  };

  /** 이 줄들 안에 든 블록의 자리. 사이에 남은 글도 하나로 넣는다 */
  const piecesOf = (parent: number | null, from: number, to: number): Piece[] => {
    const pieces: Piece[] = [];
    let cursor = from;
    for (const index of childrenOf.get(parent) ?? []) {
      const { start, end } = blocks[index]!;
      const first = Math.max(cursor, lineAt(start));
      const last = Math.min(to, lineAt(Math.max(start, end - 1)) + 1);
      // 앞의 블록과 같은 줄에 있으면 따로 나눌 수 없다
      if (last <= first) continue;
      if (parent === null || pieces.length > 0) addRest(pieces, cursor, first);
      pieces.push({ from: first, to: last, index });
      cursor = last;
    }
    if (parent === null) addRest(pieces, cursor, to);
    return pieces;
  };
  const addRest = (pieces: Piece[], from: number, to: number) => {
    const [first, last] = [skipBlank(from, to), trimEnd(from, to)];
    if (first < last) pieces.push({ from: first, to: last, index: null });
  };

  /** end는 마지막 블록 뒤의 빈 줄까지 */
  const build = (pieces: readonly Piece[], end: number): TreeBlock[] =>
    pieces.map(({ from, to, index }, at): TreeBlock => {
      const next = pieces[at + 1]?.from ?? end;
      const { kind, label, title, role, unit } = index === null ? { ...REST, unit: 'whole' as const } : blocks[index]!;
      const look: BlockLook = { kind, ...(label !== undefined && { label }), ...(title && { title }), ...(role && { role }) };
      const whole = makeBlock(look, lines.slice(from, to), from + 1, lines.slice(to, next));
      if (unit !== 'inside') return whole;

      const own = piecesOf(index, from, to);
      if (own.length === 0) return role === 'listItem' ? { ...whole, inside: { open: whole, children: [], close: null } } : whole;
      const [head, tail] = [own[0]!.from, own.at(-1)!.to];
      const closeFrom = skipBlank(tail, to);
      // 여는 줄이 따로 없으면 나눌 수 없다
      if (trimEnd(from, head) === from) return whole;
      const hasClose = closeFrom < to;
      const part = (name: 'open' | 'close', first: number, last: number, gapEnd: number) => makeBlock(hasClose ? { ...look, part: name } : look, lines.slice(first, last), first + 1, lines.slice(last, gapEnd));
      return {
        ...whole,
        inside: {
          open: part('open', from, trimEnd(from, head), head),
          children: build(own, hasClose ? closeFrom : next),
          close: hasClose ? part('close', closeFrom, to, next) : null,
        },
      };
    });

  const top = piecesOf(null, 0, lines.length);
  return { lead: lines.slice(0, top[0]?.from ?? lines.length), blocks: build(top, lines.length) };
}
