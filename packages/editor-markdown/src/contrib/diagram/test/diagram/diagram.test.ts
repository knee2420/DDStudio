import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { contribExtensions, parseMarkdown, serializeMarkdown } from '../../../../index';

const extensions = contribExtensions();
const types = (markdown: string) => parseMarkdown(markdown, extensions).content!.map(({ type }) => type);

test('화면 없이 도표를 넣는다', () => {
  expect(editMarkdown('글\n', (editor) => editor.commands.insertContentAt(3, { type: 'diagram', attrs: { code: 'pie\n  "a" : 1' } }))).toBe('글\n\n```mermaid\npie\n  "a" : 1\n```\n');
});

test('mermaid만 도표로 읽고, 다른 코드 블록은 그대로 둔다', () => {
  expect(types('글\n```mermaid\npie\n```\n글\n')).toEqual(['paragraph', 'diagram', 'paragraph']);
  for (const markdown of ['```ts\na\n```\n', '```mermaidx\na\n```\n', '```mermaid title\na\n```\n', '```mermaid\n닫지 않음\n']) expect(types(markdown)).toEqual(['codeBlock']);
  expect(types('````md\n```mermaid\npie\n```\n````\n')).toEqual(['codeBlock']);
});

test('비어 있어도, 안에 ```가 있어도 다시 열면 같다', () => {
  for (const code of ['', 'pie\n```\n끝', '  앞 빈칸\n\n뒤 빈 줄\n']) {
    const doc = parseMarkdown(serializeMarkdown({ type: 'doc', content: [{ type: 'diagram', attrs: { code } }] }, extensions), extensions);
    expect(doc.content).toEqual([{ type: 'diagram', attrs: { code } }]);
  }
});
