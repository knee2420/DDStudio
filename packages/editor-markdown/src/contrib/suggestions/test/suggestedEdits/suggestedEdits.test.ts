import type { Editor } from '@tiptap/core';
import { expect, test } from 'vitest';
import { linkDocuments, participant } from '../../../../../dev/linkDocuments';
import { contribExtensions, createEditor } from '../../../../../src/index';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { getSuggestions, isSuggesting } from '../../common/SuggestedEdits';

test('화면 없이 제안을 남긴다', () => {
  expect(editMarkdown('하나 둘 셋\n', (editor) => editor.commands.suggestReplacement({ from: 4, to: 5, text: '두울' }))).toMatch(
    /^하나 (\{--둘--\}\{\+\+두울\+\+\}|\{\+\+두울\+\+\}\{--둘--\}) 셋\n$/,
  );
});

test('파일에서 읽은 제안을 모두 수락하거나 거절한다', () => {
  const markdown = '글 {--옛--}{++새++} 끝\n';
  expect(editMarkdown(markdown, (editor) => editor.commands.acceptAllSuggestions())).toBe('글 새 끝\n');
  expect(editMarkdown(markdown, (editor) => editor.commands.rejectAllSuggestions())).toBe('글 옛 끝\n');
});

test('다른 고치기와 이어서 불러도 하나씩 부른 것과 같다', () => {
  const markdown = '하나{++추가++} 둘{--삭제--} 셋{++더++} 끝\n';
  const ids = (editor: Editor) => getSuggestions(editor.state.doc).map(({ id }) => id);
  const chained = editMarkdown(markdown, (editor) => {
    const [first, second] = ids(editor);
    editor.chain().rejectSuggestion(first).acceptSuggestion(second).run();
  });
  expect(chained).toBe('하나 둘 셋{++더++} 끝\n');

  const inserted = editMarkdown('하나 둘\n', (editor) => {
    editor.chain().insertContentAt(1, { type: 'text', text: '아주 긴 글 ' }).suggestReplacement({ from: 11, to: 12, text: '셋' }).acceptAllSuggestions().run();
  });
  expect(inserted).toBe('아주 긴 글 하나 셋\n');
});

test('제안 모드를 켜면서 이어서 제안해도 모드가 켜진다', () => {
  editMarkdown('하나\n', (editor) => {
    editor.chain().setSuggesting(true).suggestReplacement({ from: 1, to: 3, text: '둘' }).run();
    expect(isSuggesting(editor)).toBe(true);
  });
});

test('붙어 있어도 참여자가 다르면 다른 제안이다. 만든 이를 알 수 있다', () => {
  const extensions = contribExtensions();
  const [person, agent] = [participant('사람', '#1a7f3c'), participant('에이전트', '#6a00f5')];
  const first = createEditor({ markdown: '글\n', extensions, collaboration: person });
  linkDocuments(person, agent);
  const second = createEditor({ markdown: '', extensions, collaboration: agent });
  first.commands.suggestReplacement({ from: 2, to: 2, text: '하나' });
  second.commands.suggestReplacement({ from: 4, to: 4, text: '둘' });

  const suggestions = getSuggestions(first.state.doc);
  expect(suggestions.map(({ author, inserted }) => [author, inserted])).toEqual([
    ['사람', '하나'],
    ['에이전트', '둘'],
  ]);
  first.commands.acceptSuggestion(suggestions[1].id);
  first.commands.rejectSuggestion(suggestions[0].id);
  expect(second.state.doc.textContent).toBe('글둘');
});
