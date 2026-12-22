import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { contribExtensions, parseMarkdown } from '../../../../../src/index';

test('표기에 쓰는 글자가 이름에 있어도 저장하고 다시 읽으면 같다', () => {
  const attrs = { target: '가 "나" [다] {라} | &amp; #마', heading: '', label: '=바]' };
  const markdown = editMarkdown('', (editor) => editor.commands.insertContent({ type: 'wikilink', attrs }));
  expect(parseMarkdown(markdown, contribExtensions()).content?.[0].content?.[0].content?.[0].content?.[0].attrs).toMatchObject({ target: attrs.target, label: attrs.label });
});

test('이름만 같은 보통 링크와 글자는 그대로 둔다', () => {
  const markdown = '[wikilink](https://a.com) [date](https://a.com) [tagline] [@smith]\n';
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
});

test('표기와 똑같이 친 글자는 글자로 남는다', () => {
  const typed = '[tag name="가"]';
  const markdown = editMarkdown('', (editor) => editor.commands.insertContent({ type: 'text', text: typed }));
  const read = parseMarkdown(markdown, contribExtensions()).content?.[0].content?.[0].content?.[0].content;
  expect(read?.map(({ text }) => text).join('')).toBe(typed);
});
