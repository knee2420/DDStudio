import type { Node } from '@tiptap/pm/model';
import { afterAll, describe, expect, test } from 'vitest';
import sample from '../dev/sample.md?raw';
import { contribExtensions, createEditor, linePlaces, markdownSyntax, placeBlocks, readDocumentBlocks } from '../src/index';

const extensions = contribExtensions();
const LEAF = '\ufffc';

// 편집기를 글마다 새로 열면 느리다. 하나의 변환기와 스키마로 문서만 만든다
const editor = createEditor({ markdown: '', extensions });
afterAll(() => editor.destroy());

function open(markdown: string) {
  const doc = editor.pmSchema.nodeFromJSON(editor.markdown.parse(markdown));
  const blocks = readDocumentBlocks(markdown, extensions);
  const places = placeBlocks(doc, blocks);
  return { doc, blocks, places, at: linePlaces(markdown, blocks, places) };
}
const textAt = (doc: Node, range: { from: number; to: number }) => doc.textBetween(range.from, range.to, ' ', LEAF).trim();
/** 자리를 찾지 못한 블록. 인용의 안쪽은 통째로 다루므로 세지 않는다 */
const missing = (markdown: string) => {
  const { blocks, places } = open(markdown);
  return blocks.filter(({ type }, index) => type !== 'properties' && !places[index]).map(({ type, text }) => `${type}: ${text}`);
};

describe('원문의 블록마다 편집기의 자리를 찾는다', () => {
  test.each(markdownSyntax.filter(({ kind }) => kind === 'block').flatMap(({ name, example, alternates = [] }) => [example, ...alternates].map((text, index) => [`${name} ${index}`, text] as const)))('%s', (_, text) => {
    expect(missing(`앞 문단\n\n${text}\n\n뒤 문단\n`)).toEqual([]);
  });

  test('모든 기능을 담은 예시 문서', () => {
    expect(missing(sample.replaceAll('\r\n', '\n'))).toEqual([]);
  });

  test('여러 문법을 둘씩 이어도 그렇다', () => {
    const pieces = [
      '문단', '# 제목', '> 인용\n> 둘', '> [!note] 말\n> 안', '```ts\na\n\nb\n```', '---', '| a | b |\n| :-- | --- |\n| 1 | 2 |', '<table>\n<tr>\n<td>\n\n가\n\n</td>\n</tr>\n</table>',
      '<details>\n<summary>접기</summary>\n\n1. 안\n2. 둘\n\n</details>', ':::callout {type="tip"}\n\n1. 가\n2. 나\n\n:::', ':::callout {type="tip"}\n\n글\n\n- 가\n\n:::', ':::columns\n\n:::column {width="50"}\n\n왼\n\n:::\n\n:::column\n\n오른\n\n:::\n\n:::',
      '- 가\n- 나\n  - 다', '* 가\n\n* 나', '1. 하나\n   1. 안\n   2. 안둘\n2. 둘', '1. 가\n   ```\n   2. x\n   ```\n2. 나', '- [ ] 할\n  - [x] 안\n- [ ] 둘', '- 가\n  1. 나\n  2. 다', '$$\nx^2\n$$', '[^1]: 각주\n    이음', '[a]: https://x.y', '<div>\n글\n</div>',
    ];
    // 같은 이름의 링크 정의는 처음 것만 남으므로 뺀다
    const bad = pieces.flatMap((first) => pieces.filter((second) => second !== first || !first.startsWith('[a]')).map((second) => `${first}\n\n\n\n${second}\n\n끝\n`)).filter((markdown) => missing(markdown).length > 0);
    expect(bad).toEqual([]);
  });
});

describe('줄 번호로 찾는다', () => {
  const NESTED = ['- 첫째', '  - 하위', '- 둘째', '', '', '', ':::callout {type="tip"}', '', '본문', '', '- 안의 항목', '', ':::', '', ':::columns', '', ':::column', '', '왼', '', ':::', '', ':::column', '', '오른', '', ':::', '', ':::', ''].join('\n');
  const { doc, at } = open(NESTED);
  const found = (first: number, last = first) => at(first, last).map(({ place, part }) => `${part} ${textAt(doc, part === 'own' && place.head ? place.head : place)}`);

  test('목록은 항목 하나의 글만, 여러 줄이면 하위까지', () => {
    expect(found(1)).toEqual(['own 첫째']);
    expect(found(2)).toEqual(['all 하위']);
    expect(found(1, 2)).toEqual(['all 첫째 하위']);
    expect(found(1, 3)).toEqual(['all 첫째 하위', 'all 둘째']);
  });
  test('콜아웃의 여는 줄, 안의 문단과 항목, 닫는 줄', () => {
    expect(at(7, 7)[0]!.place.holdsText).toBe(true);
    expect(found(9)).toEqual(['all 본문']);
    expect(found(11)).toEqual(['all 안의 항목']);
    expect(found(13)).toHaveLength(1);
  });
  test('열 안의 글과 열 하나', () => {
    expect(found(19)).toEqual(['all 왼']);
    expect(found(23, 27)).toEqual(['all 오른']);
  });
  test('빈 줄에는 아무것도 없다', () => {
    expect(found(5)).toEqual([]);
  });
});
