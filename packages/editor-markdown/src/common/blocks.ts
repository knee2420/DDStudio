import { Fragment, type Node as ProseMirrorNode, type ResolvedPos } from '@tiptap/pm/model';

/**
 * 무엇이 블록인가. 손잡이, 블록 선택, 이동·복제·삭제, 동기화 블록이 모두 이 파일을 쓴다. 기준은 노션이다.
 * - 목록은 블록이 아니고 항목 하나하나가 블록이다. 하위 항목은 항목에 딸려 온다.
 * - 항목과 인용의 첫 글은 그 블록 자신의 글이라 따로 세지 않는다.
 * - 표는 전체가 한 블록이다.
 * - 열과 탭은 블록을 늘어놓는 틀이다. 안의 블록만 잡고, 밖까지 이어서 고르면 틀째 고른다.
 */
export interface Block {
  node: ProseMirrorNode;
  from: number;
  to: number;
}

const LISTS = ['bulletList', 'orderedList', 'taskList'];
const FRAMES = ['columns', 'tabs'];
const FRAME_PARTS = ['column', 'tab'];
/** 첫 글이 자기 글인 블록 */
const WITH_OWN_TEXT = ['listItem', 'taskItem', 'blockquote'];

export const isList = (node: ProseMirrorNode) => LISTS.includes(node.type.name);
export const isListItem = (node: ProseMirrorNode) => ['listItem', 'taskItem'].includes(node.type.name);
export const isFrame = (node: ProseMirrorNode) => FRAMES.includes(node.type.name);
const isTable = (node: ProseMirrorNode) => node.type.name === 'table';
const isOwnText = (node: ProseMirrorNode, parent: ProseMirrorNode, index: number) =>
  index === 0 && node.isTextblock && WITH_OWN_TEXT.includes(parent.type.name);

/** $pos를 감싼 depth번째 노드(또는 그 자리의 node)가 잡을 수 있는 블록인지 */
export function isBlock($pos: ResolvedPos, depth: number, node = $pos.node(depth)): boolean {
  const parent = $pos.node(depth - 1);
  if (!node.isBlock || isList(node) || isFrame(node) || FRAME_PARTS.includes(node.type.name)) return false;
  if (isOwnText(node, parent, $pos.index(depth - 1))) return false;
  return !Array.from({ length: depth }, (_, above) => $pos.node(above)).some(isTable);
}

/** 이 자리를 담은 가장 안쪽 블록 */
export function blockAt($pos: ResolvedPos): Block | null {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    if (isBlock($pos, depth)) return { node: $pos.node(depth), from: $pos.before(depth), to: $pos.after(depth) };
  }
  return null;
}

/** 바로 아래 단계의 블록과 틀. start는 parent 안쪽이 시작하는 자리다 */
export function childBlocks(parent: ProseMirrorNode, start: number): Block[] {
  if (parent.isTextblock || isTable(parent)) return [];
  const blocks: Block[] = [];
  parent.forEach((node, offset, index) => {
    const from = start + offset;
    if (isList(node) || FRAME_PARTS.includes(node.type.name)) blocks.push(...childBlocks(node, from + 1));
    else if (!isOwnText(node, parent, index)) blocks.push({ node, from, to: from + node.nodeSize });
  });
  return blocks;
}

/** 잡을 수 있는 모든 블록. 화면에 보이는 순서다 */
export function allBlocks(parent: ProseMirrorNode, start = 0): Block[] {
  return childBlocks(parent, start).flatMap((block) => [...(isFrame(block.node) ? [] : [block]), ...allBlocks(block.node, block.from + 1)]);
}

/** from~to에 걸친 블록들. 블록을 고르면 하위 블록은 딸려 오므로 따로 넣지 않는다 */
export function blocksBetween(doc: ProseMirrorNode, from: number, to: number): Block[] {
  const within = (parent: ProseMirrorNode, start: number): Block[] =>
    childBlocks(parent, start)
      .filter((block) => block.to > from && block.from < to)
      .flatMap((block) => {
        const startsInside = block.from < from && (!isFrame(block.node) || insideOnePart(block, from, to));
        const inner = startsInside ? within(block.node, block.from + 1) : [];
        return inner.length > 0 ? inner : [block];
      });
  return within(doc, 0);
}

/** from~to가 열 하나, 탭 하나 안에 다 들어가는지 */
function insideOnePart({ node, from: start }: Block, from: number, to: number): boolean {
  let inside = false;
  node.forEach((part, offset) => void (inside ||= from > start + 1 + offset && to < start + 1 + offset + part.nodeSize));
  return inside;
}

/** 항목이면 담고 있는 목록 */
export function listOf(doc: ProseMirrorNode, { from }: Block): ProseMirrorNode | null {
  const { parent } = doc.resolve(from);
  return isList(parent) ? parent : null;
}

/** 이 블록과 나란히 있는 블록들. 목록의 항목은 목록 앞뒤의 블록과도 나란하다 */
export function siblingBlocks(doc: ProseMirrorNode, { from }: Block): Block[] {
  const $from = doc.resolve(from);
  let { depth } = $from;
  while (isList($from.node(depth))) depth -= 1;
  return childBlocks($from.node(depth), $from.start(depth));
}

/** 블록들을 어디에나 넣을 수 있는 내용으로. 항목은 원래의 목록으로 감싼다 */
export function contentOf(doc: ProseMirrorNode, blocks: readonly Block[]): Fragment {
  const nodes: ProseMirrorNode[] = [];
  let last: ProseMirrorNode | null = null;
  for (const block of blocks) {
    const list = listOf(doc, block);
    if (list && list === last) {
      const open = nodes.pop()!;
      nodes.push(open.copy(open.content.addToEnd(block.node)));
    } else nodes.push(list ? list.copy(Fragment.from(block.node)) : block.node);
    last = list;
  }
  return Fragment.from(nodes);
}
