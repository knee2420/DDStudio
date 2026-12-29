import { hasBlock, isSamePlace, type DropPlace } from '../../common/moveBlocks';
import type { DocumentEditor } from '../../common/DocumentEditor';
import { BLOCK, isSelected } from '../blockMenuState';

export interface Point {
  x: number;
  y: number;
}
/** 놓을 자리와, 그것을 알리는 선이 그려질 곳 */
export interface DropSpot {
  place: DropPlace;
  line: { left: number; top: number; width: number; height: number };
}

const PART = ':is(.dd-column, .dd-tab)';
const CONTENT = '.bn-block-content';
const CONTAINER = ':is([data-content-type="callout"], [data-content-type="toggleListItem"])';
const LIST = ':is([data-content-type="bulletListItem"], [data-content-type="numberedListItem"], [data-content-type="checkListItem"])';
const THICKNESS = 3;
/** 글보다 이만큼 오른쪽이면 하위로 넣는 것으로 본다. 아웃라인과 같다 */
const INDENT = 24;
/** 오른쪽 끝에서 이만큼, 왼쪽은 손잡이보다 더 바깥이면 옆에 단을 만든다 */
const RIGHT_ZONE = 40;
const LEFT_ZONE = 48;
/** 틀의 위아래 끝. 여기는 틀의 바깥이다 */
const RIM = 5;

const ownerOf = (element: Element) => element.parentElement!.closest<HTMLElement>(`${BLOCK}, ${PART}, .bn-editor`)!;
const idOf = (element: HTMLElement) => element.dataset['id']!;
const isShown = (element: Element) => element.getBoundingClientRect().height > 0;
const ownPart = (block: HTMLElement, selector: string) => [...block.querySelectorAll<HTMLElement>(selector)].find((found) => ownerOf(found) === block);

/** 바로 안에 든, 보이는 블록들 */
function blocksIn(container: HTMLElement): HTMLElement[] {
  const group = container.matches('.bn-editor') ? container.querySelector(':scope > .bn-block-group') : null;
  const found = group ? [...group.children].map((child) => (child.matches(BLOCK) ? (child as HTMLElement) : child.querySelector<HTMLElement>(BLOCK))) : [...container.querySelectorAll<HTMLElement>(BLOCK)].filter((block) => ownerOf(block) === container);
  return found.filter((block) => block !== null && isShown(block)) as HTMLElement[];
}
const lastBefore = <Item>(items: readonly Item[], isBefore: (item: Item) => boolean): Item => items.findLast(isBefore) ?? items[0]!;

/**
 * 화면의 한 점에서 놓을 자리를 찾는다. 블록이든 파일이든 모두 이것으로 정하고, 선도 여기서 나온 곳에 그린다.
 * 줄의 위쪽 절반이면 위, 아래쪽 절반이면 아래다. dragged는 끌고 있는 이 문서의 블록이고, 놓을 수 없거나 그대로인 자리면 null이다
 */
export function findDropSpot(editor: DocumentEditor, point: Point, { dragged = [], copy = false, canSplit = false }: { dragged?: readonly string[]; copy?: boolean; canSplit?: boolean } = {}): DropSpot | null {
  const dom = editor.domElement;
  if (!dom) return null;
  const spot = within(dom, point, canSplit && editor.pmSchema.nodes['columns'] !== undefined);
  if (!spot || !hasBlock(editor, spot.place.blockId)) return null;
  const { blockId, side } = spot.place;
  if (dragged.length === 0) return spot;
  // 끌고 있는 것의 안에는 넣을 수 없다. 복제라면 바로 옆은 된다
  if (isSelected(editor, blockId, dragged) && !(copy && dragged.includes(blockId) && (side === 'before' || side === 'after'))) return null;
  return !copy && isSamePlace(editor, dragged, spot.place) ? null : spot;
}

function within(container: HTMLElement, point: Point, canSplit: boolean): DropSpot | null {
  const blocks = blocksIn(container);
  if (blocks.length === 0) return null;
  const block = lastBefore(blocks, (each) => each.getBoundingClientRect().top <= point.y);
  if (block.matches('.dd-columns')) return inColumns(block, point, canSplit);
  if (!block.matches('.bn-block-outer')) return inFrame(block, point, canSplit);
  return (canSplit && container.matches('.bn-editor, .dd-column') && beside(block, point)) || inBlock(block, point);
}

function beside(block: HTMLElement, { x, y }: Point): DropSpot | null {
  const { left, right, top, bottom } = block.getBoundingClientRect();
  const side = x > right - RIGHT_ZONE ? 'right' : x < left - LEFT_ZONE ? 'left' : null;
  if (!side || y < top || y > bottom) return null;
  const row = ownerOf(block).matches('.dd-column') ? ownerOf(ownerOf(block)).getBoundingClientRect() : { top, height: bottom - top };
  return { place: { blockId: idOf(block), side }, line: { left: (side === 'right' ? right + 4 : left - 6) - THICKNESS / 2, top: row.top, width: THICKNESS, height: row.height } };
}

function inColumns(columns: HTMLElement, point: Point, canSplit: boolean): DropSpot | null {
  const { top, bottom } = columns.getBoundingClientRect();
  if (point.y < top + RIM) return edge(columns, 'before');
  if (point.y > bottom - RIM) return edge(columns, 'after');
  const parts = [...columns.querySelectorAll<HTMLElement>('.dd-column')].filter((part) => ownerOf(part) === columns);
  return within(lastBefore(parts, (part) => part.getBoundingClientRect().left <= point.x), point, canSplit);
}

/** 탭과 동기화 원본 */
function inFrame(frame: HTMLElement, point: Point, canSplit: boolean): DropSpot | null {
  const { top, bottom } = frame.getBoundingClientRect();
  const inside = frame.matches('.dd-doc-tabs') ? [...frame.querySelectorAll<HTMLElement>('.dd-tab')].find((tab) => ownerOf(tab) === frame && isShown(tab)) : frame;
  const first = inside && blocksIn(inside)[0]?.getBoundingClientRect().top;
  if (first === undefined || point.y < top + Math.max(RIM, (first - top) / 2)) return edge(frame, 'before');
  return point.y > bottom - RIM ? edge(frame, 'after') : within(inside!, point, canSplit);
}

function inBlock(block: HTMLElement, point: Point): DropSpot | null {
  const box = block.getBoundingClientRect();
  const content = ownPart(block, CONTENT);
  if (!content) return edge(block, point.y < box.top + box.height / 2 ? 'before' : 'after');
  const isContainer = content.matches(CONTAINER) || ownPart(block, '.bn-toggle-frame') !== undefined;
  const children = blocksIn(block);
  const bottom = children.length > 0 ? content.getBoundingClientRect().bottom : box.bottom;
  if (children.length > 0 && point.y > bottom) {
    if (content.matches('[data-content-type="callout"]') && point.y > box.bottom - RIM) return edge(block, 'after');
    return within(block, point, false);
  }
  const at = (point.y - box.top) / (bottom - box.top);
  if (at < (isContainer && children.length === 0 ? 0.3 : 0.5)) return edge(block, 'before');
  if (children.length > 0) return { place: { blockId: idOf(block), side: 'first' }, line: lineAt(children[0]!, 'before') };
  const text = content.querySelector('.bn-inline-content')?.getBoundingClientRect();
  const isInside = isContainer ? at < 0.7 : content.matches(LIST) && text !== undefined && point.x > text.left + INDENT;
  if (isInside) {
    const line = lineAt(block, 'after');
    const indent = (text?.left ?? line.left) - line.left;
    return { place: { blockId: idOf(block), side: 'last' }, line: { ...line, left: line.left + indent, width: line.width - indent } };
  }
  return edge(outermost(block, point), 'after');
}

/** 딸린 것의 맨 끝에서 부모보다 왼쪽으로 빼면 부모의 아래다 */
function outermost(block: HTMLElement, point: Point): HTMLElement {
  const parent = ownerOf(block);
  const isLast = parent.matches('.bn-block-outer') && blocksIn(parent).at(-1) === block;
  return isLast && point.x < parent.getBoundingClientRect().left ? outermost(parent, point) : block;
}

const edge = (block: HTMLElement, side: 'before' | 'after'): DropSpot => ({ place: { blockId: idOf(block), side }, line: lineAt(block, side) });

function lineAt(block: HTMLElement, side: 'before' | 'after') {
  const { left, top, bottom, width } = block.getBoundingClientRect();
  return { left, top: (side === 'before' ? top - 1 : bottom + 1) - THICKNESS / 2, width, height: THICKNESS };
}
