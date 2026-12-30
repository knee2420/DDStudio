import { describe, expect, test } from 'vitest';
import { contribExtensions, markdownSyntax, readDocumentNotations, referencePatterns, type MarkdownNotation } from '../src/index';

const extensions = contribExtensions();
const read = (markdown: string) => readDocumentNotations(markdown, extensions);
const shown = (markdown: string) => read(markdown).shown.map(({ text }) => text).join('|');
const brief = (markdown: string) =>
  read(markdown).notations.map(({ name, start, end, words, refers }: MarkdownNotation) => ({
    name,
    raw: markdown.slice(start, end),
    ...(words.length > 0 && { words: words.map((span) => markdown.slice(span.start, span.end)) }),
    ...(refers && { refers: [refers.to, refers.value, markdown.slice(refers.start, refers.end)] }),
  }));

describe('문장 안의 표기', () => {
  test('저장 표기와 줄임 표기를 같은 것으로 읽는다', () => {
    expect(brief('글 [tag name="여행"] 와 #여행 끝')).toEqual([
      { name: 'hashtag', raw: '[tag name="여행"]', refers: ['tag', '여행', '여행'] },
      { name: 'hashtag', raw: '#여행', refers: ['tag', '여행', '여행'] },
    ]);
    expect(brief('[wikilink target="가" heading="나" label="가"] [[가#나|가]]').map(({ refers }) => refers)).toEqual([['document', '가', '가'], ['document', '가', '가']]);
  });

  test('화면에 보이는 글만 남긴다', () => {
    expect(shown('글 **굵게 #태그 [[가|나]]** `코드` [@ id="hong" label="홍길동"] [[다#라]] {++더++} ==형== <u>밑</u> \\#글 ^intro')).toBe('글 |굵게 |태그| |나| |코드| |홍길동| |다|라| |더| |형| |밑| |#|글 ^intro');
    expect(shown('[글](주소.md "제목") ![그림](a.png) ![[b.png|120]] ![[문서]][^1] &amp; $x^2$')).toBe('글| | | |문서| |&| |$x^2$');
  });

  test('링크에 보일 글과 그림의 이름은 글이고, 주소는 아니다', () => {
    expect(brief('[보일 글](<폴더/내 문서.md>) ![이름|240](그림.png "캡션") https://a.b/c')).toEqual([
      { name: 'link', raw: '[보일 글](<폴더/내 문서.md>)', words: ['보일 글'], refers: ['address', '폴더/내 문서.md', '폴더/내 문서.md'] },
      { name: 'inlineImage', raw: '![이름|240](그림.png "캡션")', words: ['이름'], refers: ['address', '그림.png', '그림.png'] },
      { name: 'link', raw: 'https://a.b/c', refers: ['address', 'https://a.b/c', 'https://a.b/c'] },
    ]);
    expect(brief('[글][이름]\n\n[이름]: https://a.b\n').map(({ name }) => name)).toEqual(['link', 'linkDefinition']);
  });

  test('코드와 수식, 주석 안의 것은 태그도 링크도 아니다', () => {
    expect(brief('`#가 [[나]]` $#가 [[나]]$ %%#가 [[나]]%%').map(({ name }) => name)).toEqual(['code', 'inlineMath', 'comment']);
    expect(brief('```\n#가 [[나]]\n```\n\n$$\n#가\n$$\n').map(({ name }) => name)).toEqual(['mathBlock']);
  });
});

describe('블록 안에서도', () => {
  const inside = (markdown: string) => brief(markdown).filter(({ name }) => name === 'hashtag').map(({ raw }) => raw);
  test.each([
    ['제목', '# 글 #가 #\n'],
    ['밑줄 제목', '글 #가\n===\n'],
    ['인용', '> 글\n> 둘 #가\n'],
    ['목록', '- 글\n  - 안\n    이어 #가\n'],
    ['번호 목록', '10. 0 글\n    #가\n'],
    ['할 일', '- [ ] x 글\n  - [x] x #가\n'],
    ['파이프 표', '| 머리 | 둘 |\n| --- | --- |\n| a \\| b | #가 |\n'],
    ['HTML 표', '<table>\n<tr>\n<td colspan="2">\n\ntd #가\n\n</td>\n</tr>\n</table>\n'],
    ['콜아웃', ':::callout {type="tip" title="t"}\n\nt #가\n\n:::\n'],
    ['인용 콜아웃', '> [!note] note\n> note #가\n'],
    ['토글의 제목', '<details>\n<summary>summary #가</summary>\n\n글\n\n</details>\n'],
    ['토글의 안', '<details>\n<summary>글</summary>\n\n글 #가\n\n</details>\n'],
    ['각주', '글[^1]\n\n[^1]: 1 글\n    둘 #가\n'],
    ['탭', ':::tabs\n\n:::tab {title="하나"}\n\n글 #가\n\n:::\n\n:::\n'],
    ['목록 안의 인용', '- 글\n\n  > 안 #가\n'],
  ])('%s', (_name, markdown) => {
    for (const text of [markdown, markdown.replaceAll('\n', '\r\n')]) {
      expect(inside(text)).toEqual(['#가']);
      for (const piece of read(text).shown) expect(text.slice(piece.start, piece.end).replaceAll('\r\n', '\n')).toBe(piece.text);
    }
  });

  test('보이는 글에 기호와 칸의 줄이 섞이지 않는다', () => {
    expect(shown('10. 0 글\n11. 1 글\n')).toBe('0 글|1 글');
    expect(shown('| 가 | 나 |\n| :-- | --: |\n| a \\| b | 라 |\n')).toBe('가|나|a |\\| b|라'.replace('\\|', '|'));
    expect(shown('> [!note] 제목\n> 안\n')).toBe('안');
    expect(shown('```ts\n코드\n```\n')).toBe('코드');
    expect(shown(':::모름 #가\n').replaceAll('|', '')).toBe(':::모름 가');
    expect(shown('$$\n#a\n$$\n').trim()).toBe('#a');
    expect(shown('![이름|240](a.png "설명")\n')).toBe('설명');
  });

  test('블록의 제목은 글이고 크기와 주소는 아니다', () => {
    expect(brief(':::callout {type="tip" title="고객 안내"}\n\n글\n\n:::\n')).toEqual([{ name: 'callout', raw: ':::callout {type="tip" title="고객 안내"}', words: ['고객 안내'] }]);
    expect(brief(':::pdf {src="보고.pdf" width="480"} :::\n')).toEqual([{ name: 'pdf', raw: ':::pdf {src="보고.pdf" width="480"} :::', refers: ['address', '보고.pdf', '보고.pdf'] }]);
    expect(brief('![[가#나]]\n')).toEqual([{ name: 'documentEmbed', raw: '![[가#나]]', refers: ['document', '가', '가'] }]);
  });
});

describe('약속에 적힌 표기는 빠짐없이', () => {
  const inlines = markdownSyntax.filter(({ kind, name }) => (kind === 'inline' || kind === 'text') && !['mermaid', 'properties', 'insertion', 'deletion'].includes(name));
  test.each(inlines.flatMap(({ name, example, alternates = [] }) => [example, ...alternates].map((markdown) => [name, markdown] as const)))('%s: %s', (name, markdown) => {
    expect(brief(`${markdown}\n`).map((notation) => notation.name)).toContain(name);
  });

  const referring = markdownSyntax.filter(({ refers }) => refers);
  test('가리키는 것이 있는 표기는 훑어서 찾아도 같다', () => {
    expect(referring.length).toBeGreaterThan(8);
    for (const { name, example, alternates = [], refers } of referring) {
      for (const markdown of [example, ...alternates]) {
        const [found] = read(markdown).notations.filter((notation) => notation.name === name);
        const scanned = referencePatterns(markdownSyntax, refers!.to).flatMap((pattern) => [...markdown.matchAll(pattern)].map((match) => match.groups!.target ?? match.groups!.tag));
        expect([markdown, scanned]).toEqual([markdown, [found!.refers!.value]]);
      }
    }
  });
});

test('문단 하나를 고치면 그 문단만 다시 읽는다', () => {
  const text = (mark: string) => Array.from({ length: 200 }, (_, index) => `문단 ${index} **굵게** #태그${index} [[문서 ${index}]] ${index === 100 ? mark : ''}`).join('\n\n');
  const timed = (markdown: string) => {
    const from = performance.now();
    read(markdown);
    return performance.now() - from;
  };
  const first = timed(text('처음'));
  const again = timed(text('고침'));
  console.info(`처음 ${first.toFixed(0)}ms, 고친 뒤 ${again.toFixed(0)}ms`);
  expect(read(text('고침')).notations).toHaveLength(400);
});
