import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { contribExtensions, parseMarkdown } from '../../../../../src/index';

const read = (markdown: string) => JSON.stringify(parseMarkdown(markdown, contribExtensions()));

test.each([
  '[[여행 계획]]을 보고 [[회의록#결정|지난 회의]]를 쓴다.\n',
  '- [[여행 계획]]\n- 글 ![[지도.png|120]] 글\n',
  '![[여행 계획#준비물]]\n\n글\n\n![[지도.png|240]]\n',
  '글 #여행/일본 그리고 #todo\n',
  '- #태그\n- [[#아래 제목]]\n',
])('파일에 적힌 줄임말은 그 모양 그대로 저장한다: %s', (markdown) => {
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
  expect(read(markdown)).toMatch(/"type":"(?:wikilink|documentEmbed|hashtag)"/);
});

test('코드와 주소, 모양이 다른 것은 글자로 둔다', () => {
  const markdown = '`[[코드]]` a#b C# #1 [글](https://a.com/#top)\n\n```\n[[코드]] #태그\n```\n';
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
  expect(read(markdown)).not.toMatch(/"type":"(?:wikilink|hashtag)"/);
});

test('글자로 친 [[ ]]는 다시 읽어도 글자다', () => {
  const markdown = editMarkdown('', (editor) => editor.commands.insertContent({ type: 'text', text: '[[가]]와 ![[나]]' }));
  expect(read(markdown)).not.toContain('wikilink');
});
