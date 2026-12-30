import { describe, expect, it } from 'vitest';
import { createTextExtractor, markdownExtractor, rewriteLinks, WIKI_LINK } from '../src';
import { queryTerms, termsOf } from '../src/core/terms';

const targets = (text: string) => markdownExtractor(text).links.map((link) => link.target);

describe('뽑기', () => {
  it('링크의 자리를 적힌 그대로 짚는다', () => {
    const text = '[[회의록#결정|지난 회의]]와 [계획](폴더/계획.md#일정), [빈칸](<내 문서.md>)';
    const { links } = markdownExtractor(text);
    expect(links.map(({ start, end }) => text.slice(start, end))).toEqual(['회의록', '폴더/계획.md', '내 문서.md']);
  });
  it('웹 주소와 코드 속의 글은 링크가 아니다', () => {
    expect(targets('[웹](https://a.kr/b) <br> [메일](mailto:a@b.kr) `[[코드]]`\n```sh\n[[ -f 파일 ]]\n```\n[[진짜]]')).toEqual(['진짜']);
    expect(targets('```\n[[닫지 않은 코드]]')).toEqual([]);
  });
  it('제목과 태그. 속성에 적은 태그도 본다', () => {
    const { headings, tags } = markdownExtractor('---\ntags: [일, "회의"]\n---\n# 큰 제목\n글 #일/주간 #123 a#아님\n## 작은 제목 ##\n');
    expect(headings.map(({ level, text }) => [level, text])).toEqual([[1, '큰 제목'], [2, '작은 제목']]);
    expect(tags).toEqual(['일', '회의', '일/주간']);
    expect(markdownExtractor('---\ntags:\n  - 가\n  - 나\n---\n').tags).toEqual(['가', '나']);
  });
  it('다른 문법은 모양만 더한다', () => {
    const extract = createTextExtractor({ links: [WIKI_LINK, /block target="(?<target>[^"]+)"/], markdown: false, tags: /"#(?<tag>[^\s"]+)/g });
    expect(extract('"[[가]]" block target="나.md" "#일" # 제목 아님')).toMatchObject({ links: [{ target: '가' }, { target: '나.md' }], headings: [], tags: ['일'] });
  });
  it('마크다운에서도 태그의 문법을 바꿔 넣는다', () => {
    const extract = createTextExtractor({ links: [], markdown: true, tags: [/#(?<tag>[가-힣]+)/, /\[tag name="(?<tag>[^"]+)"/] });
    expect(extract('---\ntags: 일\n---\n[tag name="여행"] #봄 `#코드`')).toMatchObject({ tags: ['일', '여행', '봄'], tagPlaces: [{ tag: '여행', start: 27, end: 29 }, { tag: '봄' }] });
  });
  it('링크만 고치고 나머지 글은 그대로 둔다', () => {
    expect(rewriteLinks('[[가]] 가 [[가|이름]] `[[가]]` [[나]]', markdownExtractor, new Map([['가', '다']]))).toEqual({ text: '[[다]] 가 [[다|이름]] `[[가]]` [[나]]', count: 2 });
  });
});

it('주소에 적지 못하는 글자는 바꿔 적는다', () => {
  const move = (text: string, from: string) => rewriteLinks(text, markdownExtractor, new Map([[from, '새 글 (1).md']])).text;
  expect(move('[가](가.md) [[가.md]] [가](<가.md>)', '가.md')).toBe('[가](새%20글%20%281%29.md) [[새 글 (1).md]] [가](<새 글 (1).md>)');
  expect(move('[가](%EA%B0%80.md)', '%EA%B0%80.md')).toBe('[가](%EC%83%88%20%EA%B8%80%20%281%29.md)');
});

describe('조각', () => {
  it('찾는 말의 조각은 그 말이 든 글에 반드시 있다', () => {
    const text = '올해 봄계획을 세웠다. Search index는 AI가 쓴다 (v2.10)';
    const terms = new Set(termsOf(text));
    for (const query of ['계획', '봄계획을 세', 'arch in', 'AI', '쓴다 (v2', '세웠다. S']) expect(queryTerms(query).filter((term) => !terms.has(term)), query).toEqual([]);
  });
  it('한 글자는 색인으로 좁힐 수 없다', () => {
    expect(queryTerms('봄')).toEqual([]);
    expect(queryTerms('--')).toEqual([]);
  });
});
