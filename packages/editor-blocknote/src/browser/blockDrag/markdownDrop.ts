import type { DocumentEditor } from '../../common/DocumentEditor';
import { readBlocks } from '../../common/markdownEditing';
import { insertBlockNodes, withNewIds } from '../../common/moveBlocks';
import { hideDropLine, showDropLine } from './dropLine';
import { findDropSpot, type Point } from './dropSpot';
import { removeIfEmpty } from './fileDrop';

/** 문장 안에 넣을 자리. 글이 있는 높이가 아니면 null. 양옆의 여백이면 그 줄의 처음이나 끝이다 */
function textAt(editor: DocumentEditor, { x, y }: Point): number | null {
  const { left, right } = editor.domElement!.querySelector('.bn-block-group')!.getBoundingClientRect();
  const found = editor.view.posAtCoords({ left: Math.min(Math.max(x, left + 8), right - 8), top: y });
  if (!found) return null;
  const $at = editor.state.doc.resolve(found.pos);
  if (!$at.parent.isTextblock) return null;
  const { top, bottom } = (editor.view.nodeDOM($at.before()) as Element).getBoundingClientRect();
  return y >= top && y <= bottom ? found.pos : null;
}

/** 앱의 다른 곳에서 끌어 온 것이 놓일 자리를 보인다. inline이면 글 위에서는 글자 사이에 넣는다. 놓을 곳이 없으면 false */
export function showDropAt(editor: DocumentEditor, point: Point, inline: boolean): boolean {
  const at = inline ? textAt(editor, point) : null;
  if (at !== null) {
    const { left, top, bottom } = editor.view.coordsAtPos(at);
    showDropLine({ left: left - 1, top, width: 2, height: bottom - top }, 'inline');
    return true;
  }
  const spot = findDropSpot(editor, point);
  if (spot) showDropLine(spot.line);
  else hideDropLine();
  return spot !== null;
}

/** 보인 자리에 넣는다 */
export function dropMarkdownAt(editor: DocumentEditor, point: Point, markdown: string, inline: boolean): boolean {
  hideDropLine();
  const at = inline ? textAt(editor, point) : null;
  if (at !== null) return editor.commands.replaceMarkdown({ at: { from: at, to: at }, markdown });
  const spot = findDropSpot(editor, point);
  const { blocks } = readBlocks(editor, markdown.trim());
  if (!spot || !insertBlockNodes(editor, spot.place, blocks.map(withNewIds))) return false;
  removeIfEmpty(editor, spot.place);
  return true;
}
