import { typeOf } from '../../../common/blocks';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import type { DocumentRange } from '../../../common/documentTarget';

/** 커서가 있는 곳의 글. 이어 쓸 글을 부탁할 때 쓴다 */
export interface WritingPlace {
  /** 문서 처음부터 커서까지 */
  before: string;
  after: string;
  /** 커서가 있는 문단의 앞부분과 뒷부분 */
  blockBefore: string;
  blockAfter: string;
  /** 커서가 든 제목. 없으면 null */
  heading: string | null;
}

/** 글을 고르고 있거나, 글자를 조합하고 있거나, 글이 없는 곳이면 null */
export function readWritingPlace(editor: DocumentEditor): WritingPlace | null {
  const { doc, selection: { empty, $head, head } } = editor.state;
  if (!empty || !$head.parent.isTextblock || $head.parent.type.spec.code || editor.view.composing) return null;
  let heading: string | null = null;
  doc.nodesBetween(0, head, (node, pos) => {
    if (node.type.name === 'blockContainer' && typeOf(node) === 'heading' && pos < $head.before()) heading = node.firstChild!.textContent;
    return true;
  });
  const { parent, parentOffset } = $head;
  return {
    before: doc.textBetween(0, head, '\n'),
    after: doc.textBetween(head, doc.content.size, '\n'),
    blockBefore: parent.textBetween(0, parentOffset),
    blockAfter: parent.textBetween(parentOffset, parent.content.size),
    heading,
  };
}

/** 글이나 커서가 바뀔 때, 그리고 글자 조합이 끝날 때 부른다 */
export function watchWriting(editor: DocumentEditor, listener: () => void): () => void {
  const { dom } = editor.view;
  // 조합이 끝난 것은 편집기가 그 글을 문서에 넣은 뒤에 알린다
  const composed = () => setTimeout(listener);
  editor._tiptapEditor.on('transaction', listener);
  dom.addEventListener('compositionend', composed);
  return () => {
    editor._tiptapEditor.off('transaction', listener);
    dom.removeEventListener('compositionend', composed);
  };
}

/** 고른 자리. 블록 여럿에 걸치면 그 블록들을 통째로 잡는다. 고른 글이 없으면 null */
export function readSelectedRange(editor: DocumentEditor): DocumentRange | null {
  const { empty, from, to, $from, $to } = editor.state.selection;
  if (empty) return null;
  if ($from.sameParent($to) && $from.parent.inlineContent) return { from, to };
  const blocks = $from.blockRange($to, (node) => node.type.name === 'blockGroup');
  return blocks && { from: blocks.start, to: blocks.end };
}
