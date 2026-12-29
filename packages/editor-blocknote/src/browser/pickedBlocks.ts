import { blocksToMarkdown } from '../common/blockActions';
import type { DocumentEditor } from '../common/DocumentEditor';
import { hasBlock } from '../common/moveBlocks';
import { blockElement, clearSelectedBlockIds, getSelectedBlockIds, topmostBlockIds, watchSelectedBlockIds } from './blockMenuState';

/** 이어져 있는 블록들 */
export interface BlockRun {
  ids: readonly string[];
  markdown: string;
  /** 보이는 글. 블록마다 한 줄 */
  text: string;
  /** 화면에서 처음과 끝 블록 */
  first: HTMLElement;
  last: HTMLElement;
  /** 처음 블록과 똑같이 적힌 블록 가운데 몇 번째인지. 1부터 */
  nth: number;
}

/** 여백에서 끌어 골라 둔 블록이 달라지면 부른다 */
export const watchPickedBlocks = (editor: DocumentEditor, listener: () => void): (() => void) => watchSelectedBlockIds(editor, listener);
/** 골라 둔 블록. 딸린 것은 부모에 들어 있으므로 뺀다 */
export const readPickedBlocks = (editor: DocumentEditor): readonly string[] => topmostBlockIds(editor, getSelectedBlockIds(editor)).filter((id) => hasBlock(editor, id));
export const clearPickedBlocks = (editor: DocumentEditor): void => clearSelectedBlockIds(editor);

/** 블록들을 이어진 것끼리 묶어 읽는다. 이 문서에 없는 블록이 있으면 빈 목록 */
export function readBlockRuns(editor: DocumentEditor, ids: readonly string[]): BlockRun[] {
  const dom = editor.domElement;
  if (!dom || ids.length === 0 || !ids.every((id) => hasBlock(editor, id))) return [];
  const groups: string[][] = [];
  for (const id of ids) {
    const group = groups.at(-1);
    if (group && editor.getPrevBlock(id)?.id === group.at(-1)) group.push(id);
    else groups.push([id]);
  }
  return groups.flatMap((group) => {
    const [first, last] = [blockElement(dom, group[0]!), blockElement(dom, group.at(-1)!)];
    return first && last ? [{ ids: group, markdown: blocksToMarkdown(editor, group).trim(), text: group.map((id) => blockElement(dom, id)?.textContent.trim()).filter(Boolean).join('\n'), first, last, nth: nthOf(editor, group[0]!) }] : [];
  });
}

function nthOf(editor: DocumentEditor, id: string): number {
  const own = editor.getBlock(id)!;
  const markdown = blocksToMarkdown(editor, [id]);
  let nth = 0;
  editor.forEachBlock((block) => {
    if (block.type === own.type && blocksToMarkdown(editor, [block.id]) === markdown) nth += 1;
    return block.id !== id;
  });
  return Math.max(1, nth);
}
