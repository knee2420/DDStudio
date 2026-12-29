import { Fragment, type Node as ProseMirrorNode, type ResolvedPos } from '@tiptap/pm/model';
import type { Selection } from '@tiptap/pm/state';

/**
 * 문서에서 블록을 찾는다. Marker와 동기화 블록이 쓴다. 블록을 고치는 일은 BlockNote의 API로 한다.
 * - BlockNote의 블록 하나하나가 블록이다. 하위 블록은 딸려 온다.
 * - 표는 전체가 한 블록이다.
 * - 열과 탭은 블록을 늘어놓는 틀이다. 안의 블록만 잡고, 밖까지 이어서 고르면 틀째 고른다.
 */
export interface Block {
  node: ProseMirrorNode;
  from: number;
  to: number;
}

const FRAMES = ['columns', 'tabs'];
const FRAME_PARTS = ['column', 'tab'];

/** BlockNote가 블록으로 다루는 노드. 상자(blockContainer)이거나 블록을 담는 틀이다 */
export const isBlockNode = (node: ProseMirrorNode) => node.type.isInGroup('bnBlock');
export const isFrame = (node: ProseMirrorNode) => FRAMES.includes(node.type.name);
/** 안의 블록을 늘어놓기만 하는 블록의 종류인지 */
export const isFrameType = (type: string) => FRAMES.includes(type);
const isFramePart = (node: ProseMirrorNode) => FRAME_PARTS.includes(node.type.name);

/** 블록의 종류를 정하는 노드. 상자면 그 안의 내용이다 */
export const contentNode = (block: ProseMirrorNode): ProseMirrorNode => (block.type.name === 'blockContainer' ? block.firstChild! : block);
export const typeOf = (block: ProseMirrorNode): string => contentNode(block).type.name;

/** 이 자리를 담은 가장 안쪽 블록 */
export function blockAt($pos: ResolvedPos): Block | null {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    if (isBlockNode(node) && !isFrame(node) && !isFramePart(node)) return { node, from: $pos.before(depth), to: $pos.after(depth) };
  }
  return null;
}

/** 바로 아래 단계의 블록과 틀. start는 parent 안쪽이 시작하는 자리다 */
export function childBlocks(parent: ProseMirrorNode, start: number): Block[] {
  const blocks: Block[] = [];
  parent.forEach((node, offset) => {
    const from = start + offset;
    if (node.type.name === 'blockGroup' || isFramePart(node)) blocks.push(...childBlocks(node, from + 1));
    else if (isBlockNode(node)) blocks.push({ node, from, to: from + node.nodeSize });
  });
  return blocks;
}

/** from~to에 걸친 블록들. 블록을 고르면 하위 블록은 딸려 오므로 따로 넣지 않는다 */
export function blocksBetween(doc: ProseMirrorNode, from: number, to: number): Block[] {
  const within = (parent: ProseMirrorNode, start: number): Block[] =>
    childBlocks(parent, start)
      .filter((block) => block.to > from && block.from < to)
      .flatMap((block) => {
        const startsInside = block.from < from && (isFrame(block.node) ? insideOnePart(block, from, to) : startsInChildren(block, from));
        const inner = startsInside ? within(block.node, block.from + 1) : [];
        return inner.length > 0 ? inner : [block];
      });
  return within(doc, 0);
}

/** from이 블록 자신의 글이 아니라 하위 블록에 있는지 */
const startsInChildren = ({ node, from: start }: Block, from: number): boolean => node.type.name !== 'blockContainer' || from >= start + 1 + node.firstChild!.nodeSize;

/** from~to가 열 하나, 탭 하나 안에 다 들어가는지 */
function insideOnePart({ node, from: start }: Block, from: number, to: number): boolean {
  let inside = false;
  node.forEach((part, offset) => void (inside ||= from > start + 1 + offset && to < start + 1 + offset + part.nodeSize));
  return inside;
}

/** 고른 것이 걸친 블록들. 커서만 있으면 커서가 든 블록이다 */
export function selectedBlocks({ $from, $to, from, to }: Selection): Block[] {
  return blocksBetween($from.doc, blockAt($from)?.from ?? from, blockAt($to)?.to ?? to);
}

export const contentOf = (blocks: readonly Block[]): Fragment => Fragment.from(blocks.map(({ node }) => node));
