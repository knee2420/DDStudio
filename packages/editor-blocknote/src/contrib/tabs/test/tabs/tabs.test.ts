import { expect, test } from 'vitest';
import { before, editMarkdown } from '../../../../../test/editMarkdown';

const TABS = ':::tabs\n\n:::tab {title="하나"}\n\n첫째\n\n:::\n\n:::tab {title="둘"}\n\n둘째\n\n:::\n\n:::\n';

test('화면 없이 탭을 더하고, 이름을 바꾸고, 지운다', () => {
  expect(editMarkdown(TABS, (editor) => editor.chain().setTextSelection(before(editor, '첫째')).addTab({ title: '셋' }).insertContent({ type: 'text', text: '셋째' }).run())).toBe(
    TABS.replace(/\n:::\n$/, '\n:::tab {title="셋"}\n\n셋째\n\n:::\n\n:::\n'),
  );
  expect(editMarkdown(TABS, (editor) => editor.commands.renameTab({ pos: 1, index: 1, title: '새 이름' }))).toBe(TABS.replace('둘"', '새 이름"'));
  expect(editMarkdown(TABS, (editor) => editor.commands.removeTab({ pos: 1, index: 0 }))).toBe(':::tabs\n\n:::tab {title="둘"}\n\n둘째\n\n:::\n\n:::\n');
});

test('마지막 하나는 지우지 않고, 탭 밖에서는 아무 일도 하지 않는다', () => {
  editMarkdown(':::tabs\n\n:::tab {title="하나"}\n\n첫째\n\n:::\n\n:::\n', (editor) => expect(editor.commands.removeTab({ pos: 1, index: 0 })).toBe(false));
  editMarkdown('글\n', (editor) => expect(editor.commands.addTab()).toBe(false));
});
