import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('화면 없이 속성을 바꾸고 더한다', () => {
  const markdown = '---\ntitle: 가 # 주석\n---\n\n글\n';
  expect(editMarkdown(markdown, (editor) => editor.commands.setProperties({ title: '나' }))).toBe('---\ntitle: 나 # 주석\n---\n\n글\n');
  expect(editMarkdown(markdown, (editor) => editor.commands.addProperty({ name: 'done', kind: 'checkbox' }))).toBe('---\ntitle: 가 # 주석\ndone: false\n---\n\n글\n');
  expect(editMarkdown('글\n', (editor) => editor.commands.addProperty({ name: 'n', kind: 'number' }))).toBe('---\nn: 0\n---\n\n글\n');
});

test('이미 있는 이름은 더하지 않고, 읽을 수 없는 속성은 고치지 않는다', () => {
  editMarkdown('---\ntitle: 가\n---\n\n글\n', (editor) => expect(editor.commands.addProperty({ name: 'title', kind: 'text' })).toBe(false));
  const broken = '---\na: [\n---\n\n글\n';
  expect(editMarkdown(broken, (editor) => expect(editor.commands.setProperties({ b: 1 })).toBe(false))).toBe(broken);
});

test('속성의 이름을 바꾸고 순서를 옮긴다', () => {
  const markdown = '---\na: 1 # 주석\nb: 2\n---\n\n글\n';
  expect(editMarkdown(markdown, (editor) => editor.commands.renameProperty({ from: 'a', to: 'alpha' }))).toBe('---\nalpha: 1 # 주석\nb: 2\n---\n\n글\n');
  expect(editMarkdown(markdown, (editor) => editor.commands.moveProperty({ from: 'b', to: 'a' }))).toBe('---\nb: 2\na: 1 # 주석\n---\n\n글\n');
});
