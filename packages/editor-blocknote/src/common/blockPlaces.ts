import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { contentNode, isBlockNode, typeOf } from './blocks';
import type { MarkdownBlock } from './markdownDocument';

/** 원문의 블록 하나가 편집기 문서의 어디에 놓였는지 */
export interface BlockPlace {
  /** 하위 블록까지의 자리 */
  from: number;
  to: number;
  /** 하위 블록을 뺀 블록 자신의 자리. 자신의 글이 없는 틀이면 null */
  head: { from: number; to: number } | null;
  /** 안의 맨 앞에 무언가를 놓을 자리. 안에 블록이 없으면 null */
  inside: number | null;
  /** 첫 문단이 이 블록의 글로 들어왔는지. 그러면 head는 여는 줄이 아니라 그 문단이다 */
  holdsText?: true;
}

interface Item {
  node: ProseMirrorNode;
  from: number;
}

const LIST_ITEMS = ['bulletListItem', 'numberedListItem', 'checkListItem'];
/** 원문에서 읽은 이름과 편집기의 이름이 다른 것 */
const NAMES: Readonly<Record<string, readonly string[]>> = {
  listItem: LIST_ITEMS,
  toggle: ['toggleListItem'],
  code: ['codeBlock'],
  html: ['rawBlock'],
  linkDefinition: ['rawBlock'],
};
const matches = (block: MarkdownBlock, { node }: Item) => (NAMES[block.type] ?? [block.type]).includes(typeOf(node));

/** 바로 아래 단계의 블록. 열과 탭도 펼치지 않고 하나로 센다 */
function childrenOf(node: ProseMirrorNode, from: number): Item[] {
  const items: Item[] = [];
  node.forEach((child, offset) => {
    const at = from + 1 + offset;
    if (child.type.name === 'blockGroup') items.push(...childrenOf(child, at));
    else if (isBlockNode(child)) items.push({ node: child, from: at });
  });
  return items;
}

/** 원문에 없는 줄. 빈 줄이 이어지면 편집기가 빈 문단을 둔다 */
const isBlank = ({ node }: Item) => typeOf(node) === 'paragraph' && node.childCount === 1 && contentNode(node).childCount === 0;

function placeOf({ node, from }: Item): BlockPlace {
  const to = from + node.nodeSize;
  if (node.type.name !== 'blockContainer') return { from, to, head: null, inside: from + 1 };
  const head = { from: from + 1, to: from + 1 + node.firstChild!.nodeSize };
  return { from, to, head, inside: node.childCount > 1 ? head.to + 1 : null };
}

/** 순서를 지키며 종류가 같은 것끼리 짝짓는다 */
function pair(blocks: readonly number[], items: readonly Item[], same: (block: number, item: Item) => boolean): Array<[number, Item]> {
  const pairs: Array<[number, Item]> = [];
  let start = 0;
  while (start < blocks.length && start < items.length && same(blocks[start]!, items[start]!)) pairs.push([blocks[start]!, items[start++]!]);
  let [a, b] = [blocks.length, items.length];
  const tail: Array<[number, Item]> = [];
  while (a > start && b > start && same(blocks[a - 1]!, items[b - 1]!)) tail.push([blocks[--a]!, items[--b]!]);
  // 앞뒤로 맞지 않고 남은 것만 가장 길게 맞는 짝을 찾는다
  const [rows, columns] = [a - start, b - start];
  if (rows > 0 && columns > 0 && rows * columns <= 1_000_000) {
    const best = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
    for (let i = rows - 1; i >= 0; i -= 1) {
      for (let j = columns - 1; j >= 0; j -= 1) {
        best[i]![j] = same(blocks[start + i]!, items[start + j]!) ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
      }
    }
    for (let [i, j] = [0, 0]; i < rows && j < columns; ) {
      if (same(blocks[start + i]!, items[start + j]!)) pairs.push([blocks[start + i++]!, items[start + j++]!]);
      else if (best[i + 1]![j]! >= best[i]![j + 1]!) i += 1;
      else j += 1;
    }
  }
  return [...pairs, ...tail.reverse()];
}

/**
 * 원문의 블록(`readDocumentBlocks`)마다 편집기 문서의 자리를 찾는다. 글자를 견주지 않고 둘의 나무를 나란히 따라간다.
 * 화면에 블록으로 나오지 않는 것(문서 속성)은 null이다
 */
export function placeBlocks(doc: ProseMirrorNode, blocks: readonly MarkdownBlock[]): Array<BlockPlace | null> {
  const places: Array<BlockPlace | null> = blocks.map(() => null);
  const inner = new Map<number | null, number[]>();
  blocks.forEach(({ type, parentIndex }, index) => {
    if (type !== 'properties') inner.set(parentIndex, [...(inner.get(parentIndex) ?? []), index]);
  });
  const same = (index: number, item: Item) => matches(blocks[index]!, item);
  const visit = (indexes: readonly number[], all: readonly Item[]) => {
    const items = all.filter((item) => !isBlank(item));
    for (const [index, item] of pair(indexes, items, same)) {
      places[index] = placeOf(item);
      let own = inner.get(index);
      if (!own) continue;
      let below = childrenOf(item.node, item.from);
      if (blocks[index]!.type === 'listItem') below = below.filter(({ node }) => LIST_ITEMS.includes(typeOf(node)));
      // 콜아웃처럼 글을 바로 가진 블록은 첫 문단이 그 블록의 글이 된다
      const [first] = own;
      const { head } = places[index];
      if (head && contentNode(item.node).childCount > 0 && blocks[first!]!.type === 'paragraph' && own.length > below.filter((child) => !isBlank(child)).length) {
        places[first!] = { ...head, head, inside: null };
        places[index] = { ...places[index], holdsText: true };
        own = own.slice(1);
      }
      visit(own, below);
    }
  };
  visit(inner.get(null) ?? [], childrenOf(doc, -1));
  return places;
}

/** 줄 범위에 놓인 것 하나. part가 own이면 하위 블록을 뺀 블록 자신이다 */
export interface LinePlace {
  place: BlockPlace;
  part: 'all' | 'own';
}

/** 원문의 줄 번호로 자리를 찾는다. 줄은 1부터 세고 last도 들어간다 */
export function linePlaces(markdown: string, blocks: readonly MarkdownBlock[], places: ReadonlyArray<BlockPlace | null>): (first: number, last: number) => LinePlace[] {
  const starts = [0, ...Array.from(markdown.matchAll(/\r\n|\n|\r/g), (match) => match.index + match[0].length)];
  const lineOf = (offset: number) => {
    let [low, high] = [0, starts.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
  const lines = blocks.map(({ start, end }) => [lineOf(start), lineOf(Math.max(start, end - 1))] as const);
  const inner = new Map<number | null, number[]>();
  blocks.forEach(({ parentIndex }, index) => inner.set(parentIndex, [...(inner.get(parentIndex) ?? []), index]));

  return (first, last) => {
    const found: LinePlace[] = [];
    const visit = (indexes: readonly number[]) => {
      for (const index of indexes) {
        const [from, to] = lines[index]!;
        if (to < first) continue;
        if (from > last) break;
        const place = places[index];
        if (from >= first && to <= last) {
          if (place) found.push({ place, part: 'all' });
        } else if (from >= first || to <= last) {
          // 여는 줄이나 닫는 줄만 든 블록
          if (place && (from >= first || !inner.get(index)?.some((child) => lines[child]![1] >= first))) found.push({ place, part: 'own' });
          else visit(inner.get(index) ?? []);
        } else {
          const count = found.length;
          visit(inner.get(index) ?? []);
          // 안의 블록으로 나뉘지 않은 줄은 그 블록의 것이다
          if (found.length === count && place) found.push({ place, part: 'own' });
        }
      }
    };
    visit(inner.get(null) ?? []);
    return found;
  };
}
