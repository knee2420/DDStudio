import { Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Selection, SelectionRange, type SelectionBookmark, type Transaction } from '@tiptap/pm/state';
import type { Mappable } from '@tiptap/pm/transform';
import { blockAt, blocksBetween, contentOf, type Block } from './blocks';
import { deleteBlocks } from './editBlocks';

/**
 * 블록을 통째로 고른 것. 목록의 마지막 항목과 그 아래 제목처럼 단계가 다른 블록도 함께 고른다.
 * Tiptap의 NodeRangeSelection은 같은 단계만 고를 수 있어서 따로 둔다.
 */
export class BlockSelection extends Selection {
  readonly blocks: readonly Block[];

  private constructor(doc: ProseMirrorNode, blocks: readonly Block[], backward: boolean) {
    const ranges = blocks.map(({ from, to }) => new SelectionRange(doc.resolve(from), doc.resolve(to)));
    const start = ranges[0].$from;
    const end = ranges.at(-1)!.$to;
    super(backward ? end : start, backward ? start : end, ranges);
    this.blocks = blocks;
  }

  /** from~to에 걸친 블록을 고른다. 블록이 없으면 가까운 글자 자리로 간다 */
  static create(doc: ProseMirrorNode, from: number, to: number, backward = false): Selection {
    const blocks = blocksBetween(doc, from, to);
    return blocks.length > 0 ? new BlockSelection(doc, blocks, backward) : Selection.near(doc.resolve(Math.min(from, doc.content.size)), -1);
  }

  /** 위쪽으로 골라 온 것인지 */
  get backward(): boolean {
    return this.head < this.anchor;
  }

  // Selection은 첫 범위의 끝을 돌려준다
  override get $to() {
    return this.ranges.at(-1)!.$to;
  }

  override eq(other: Selection): boolean {
    return other instanceof BlockSelection && other.anchor === this.anchor && other.head === this.head;
  }

  override map(doc: ProseMirrorNode, mapping: Mappable): Selection {
    return this.getBookmark().map(mapping).resolve(doc);
  }

  override content(): Slice {
    return new Slice(contentOf(this.$from.doc, this.blocks), 0, 0);
  }

  override replace(tr: Transaction, content = Slice.empty): void {
    if (content.size > 0) super.replace(tr, content);
    else deleteBlocks(tr, this.blocks);
  }

  override toJSON() {
    return { type: 'blocks', anchor: this.anchor, head: this.head };
  }

  static override fromJSON(doc: ProseMirrorNode, { anchor, head }: { anchor: number; head: number }): Selection {
    return BlockSelection.create(doc, Math.min(anchor, head), Math.max(anchor, head), head < anchor);
  }

  override getBookmark(): SelectionBookmark {
    return bookmark(this.anchor, this.head);
  }
}

BlockSelection.prototype.visible = false;
Selection.jsonID('blocks', BlockSelection);

const bookmark = (anchor: number, head: number): SelectionBookmark => ({
  // 고른 블록의 바로 앞뒤에 들어온 것은 고른 것에 넣지 않는다
  map: (mapping) => bookmark(mapping.map(anchor, anchor < head ? 1 : -1), mapping.map(head, anchor < head ? -1 : 1)),
  resolve: (doc) => BlockSelection.fromJSON(doc, { anchor, head }),
});

/** 고른 것이 걸친 블록들. 글자만 골랐거나 커서만 있으면 그 글자가 든 블록이다 */
export function selectedBlocks(selection: Selection): readonly Block[] {
  if (selection instanceof BlockSelection) return selection.blocks;
  const { $from, $to, from, to } = selection;
  if (selection instanceof NodeSelection && selection.node.isBlock) return blocksBetween($from.doc, from, to);
  return blocksBetween($from.doc, blockAt($from)?.from ?? from, blockAt($to)?.to ?? to);
}

/** 블록 하나를 통째로 고른 것인지. 이미지는 문장 안에도 들어가지만, 한 줄에 혼자 있으면 블록이다 */
export function isWholeBlock(selection: Selection): boolean {
  if (selection instanceof BlockSelection) return true;
  if (!(selection instanceof NodeSelection)) return false;
  return selection.node.isBlock || (selection.node.type.name === 'image' && selection.$from.parent.childCount === 1);
}
