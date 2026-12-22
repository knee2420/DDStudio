import { contribExtensions, createEditor, type CollaborationSession } from '../src/index';
import { linkDocuments, participant } from './linkDocuments';

const TEXT = '에이전트가 쓰고 있습니다. 이 글이 써지는 동안 다른 곳을 고쳐도 섞이지 않습니다.';

/** 화면 없는 에이전트 흉내: 같은 문서에 들어와 끝에 한 글자씩 쓰고 나간다. 그만둘 때 부를 함수를 돌려준다 */
export function callAgent(me: CollaborationSession, onLeave: () => void): () => void {
  const session = participant('에이전트', '#6a00f5');
  const unlink = linkDocuments(me, session);
  const editor = createEditor({ markdown: '', extensions: contribExtensions(), collaboration: session });
  const leave = () => {
    clearInterval(timer);
    editor.destroy();
    session.awareness.destroy();
    unlink();
    onLeave();
  };

  const letters = [...TEXT];
  editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' });
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  const timer = setInterval(() => {
    const letter = letters.shift();
    if (letter) editor.commands.insertContent({ type: 'text', text: letter });
    else leave();
  }, 80);
  return leave;
}
