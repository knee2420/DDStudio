import type { Demo } from '../../../../../dev/demo';
import doc from './doc.md?raw';
import markdown from './roundtrip.md?raw';

const demo: Demo = {
  group: 'review',
  order: 9,
  title: '회색 제안',
  description: '커서 뒤에 이어 쓸 글을 회색으로 보이고, 받으면 문서에 넣습니다.',
  doc,
  markdown,
  onReady: (editor) => {
    editor.focus();
    editor.commands.setTextSelection(editor.state.doc.content.size - 3);
    editor.commands.showInlineSuggestion(' 그래서 다음 달에는 **시험 판매**부터 시작합니다.');
  },
};

export default demo;
