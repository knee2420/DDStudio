import type { Citation } from 'contracts';
import { describe, expect, it, vi } from 'vitest';
import { citationLink, createCitations, createScholarSearch, crossref, formatInText, formatReference, isSameWork, openAlex, parseBibtex, parseNames, parseRis, readCitationLinks, restyle, writeReferences, type NewCitation } from '../src/index';

let count = 0;
const { create } = createCitations({ createId: () => `c${(count += 1)}`, now: () => 1 });
const of = (id: string, given: NewCitation): Citation => ({ ...create(given), citationId: id });
const english = of('smith', { kind: 'article', title: 'Museum visitors', authors: parseNames('Smith, John A.; Lee, Ann'), year: 2015, venue: 'Tourism', volume: '4', issue: '2', pages: '10-20', doi: 'https://doi.org/10.1000/AB.1' });
const korean = of('bae', { kind: 'book', title: '미술관의 하루', authors: parseNames('배재훈, 김철수, 이영희'), year: 2020, venue: '망고출판' });
const nobody = of('web', { kind: 'web', title: 'Opening hours', url: 'https://example.com' });
const all = new Map([english, korean, nobody].map((citation) => [citation.citationId, citation]));

it('이름을 성과 이름으로 가른다', () => {
  expect(parseNames('배재훈, 남궁민수')).toEqual([{ family: '배', given: '재훈' }, { family: '남궁', given: '민수' }]);
  expect(parseNames('Lovelace, Ada')).toEqual([{ family: 'Lovelace', given: 'Ada' }]);
  expect(parseNames('Ada Lovelace, Alan Turing')).toHaveLength(2);
  expect(parseNames('Ada Lovelace and World Bank')).toHaveLength(2);
});

describe('양식', () => {
  it('본문의 인용', () => {
    expect(['apa', 'mla', 'chicago', 'ieee'].map((style) => formatInText(english, style, { page: '3', number: 2 }))).toEqual(['(Smith & Lee, 2015, p. 3)', '(Smith and Lee 3)', '(Smith and Lee 2015, 3)', '[2, p. 3]']);
    expect(formatInText(english, 'apa', { narrative: true })).toBe('Smith and Lee (2015)');
    expect(formatInText(korean, 'apa')).toBe('(배재훈 외, 2020)');
    expect(formatInText(nobody, 'apa')).toBe('(Opening hours, n.d.)');
  });
  it('참고문헌', () => {
    expect(formatReference(english, 'apa')).toBe('Smith, J. A., & Lee, A. (2015). Museum visitors. *Tourism*, *4*(2), 10–20. https://doi.org/10.1000/ab.1');
    expect(formatReference(english, 'mla')).toBe('Smith, John A., and Ann Lee. “Museum visitors.” *Tourism*, vol. 4, no. 2, 2015, pp. 10–20. https://doi.org/10.1000/ab.1');
    expect(formatReference(english, 'chicago')).toBe('Smith, John A., and Ann Lee. 2015. “Museum visitors.” *Tourism* 4 (2): 10–20. https://doi.org/10.1000/ab.1');
    expect(formatReference(english, 'ieee', 3)).toBe('\\[3\\] J. A. Smith and A. Lee, “Museum visitors,” *Tourism*, vol. 4, no. 2, pp. 10–20, 2015. https://doi.org/10.1000/ab.1');
    expect(formatReference(korean, 'apa')).toBe('배재훈, 김철수, 이영희 (2020). *미술관의 하루*. 망고출판.');
    expect(formatReference(nobody, 'apa')).toBe('Opening hours. (n.d.). https://example.com');
  });
});

describe('문서 속의 인용', () => {
  const text = `관람객이 늘었다 ${citationLink(korean, 'apa')}. ${citationLink(english, 'apa', { narrative: true, page: '3' })}도 같다.\n`;
  it('링크로 적고 다시 읽는다. 코드 속의 것은 뺀다', () => {
    expect(readCitationLinks(`${text}\n\`\`\`\n${text}\n\`\`\`\n`)).toMatchObject([{ citationId: 'bae', label: '(배재훈 외, 2020)', narrative: false, page: null }, { citationId: 'smith', narrative: true, page: '3' }]);
  });
  it('양식을 바꾸면 번호까지 맞추고, 되돌리면 처음 글이 된다', () => {
    const numbered = restyle(text, all, 'ieee');
    expect(readCitationLinks(numbered).map(({ label }) => label)).toEqual(['[1]', 'Smith and Lee [2, p. 3]']);
    expect(restyle(numbered, all, 'apa')).toBe(text);
  });
  it('참고문헌은 인용한 것만, 양식의 차례로. 손으로 더한 줄은 남긴다', () => {
    const written = writeReferences(text, all, 'apa');
    expect(written).toContain('## 참고문헌\n\n- 배재훈');
    expect(written).not.toContain('Opening hours');
    expect(writeReferences(written, all, 'apa')).toBe(written);
    const added = `${written}- 내가 적은 책\n\n## 부록\n\n끝\n`;
    const restyled = restyle(added, all, 'ieee');
    expect(restyled).toMatch(/- \\\[1\\\] 배재훈[\s\S]*- \\\[2\\\] J\. A\. Smith[\s\S]*- 내가 적은 책\n\n## 부록\n\n끝\n$/);
    expect(restyled.match(/미술관의 하루/g)).toHaveLength(1);
  });
  it('모르는 번호는 그대로 둔다', () => expect(restyle('[(누구)](#cite-zzz)', all, 'mla')).toBe('[(누구)](#cite-zzz)'));
});

it('BibTeX와 RIS를 읽는다', () => {
  expect(parseBibtex('@article{a, title = {The {Louvre} guide}, author = "Smith, John and Lee, Ann", year = 2015, pages={1--9},\n journal={Tourism}}\n@comment{x, title={y}}')).toMatchObject([{ title: 'The Louvre guide', authors: [{ family: 'Smith' }, { family: 'Lee' }], year: 2015, venue: 'Tourism' }]);
  expect(parseRis('TY  - JOUR\r\nTI  - 제목\r\nAU  - 배재훈\r\nPY  - 2020/01\r\nSP  - 3\r\nEP  - 9\r\nER  - \r\n')).toMatchObject([{ kind: 'article', title: '제목', year: 2020, pages: '3–9' }]);
});

it('여러 곳에서 찾아 같은 것은 합치고, 답하지 않은 곳을 알린다', async () => {
  const answers: Record<string, unknown> = {
    openalex: { results: [{ display_name: 'Museum visitors', publication_year: 2015, doi: 'https://doi.org/10.1000/ab.1', authorships: [{ author: { display_name: 'John Smith' } }], cited_by_count: 7, open_access: { is_oa: true, oa_url: 'https://x.org/a.pdf' }, abstract_inverted_index: { Many: [0], visitors: [1] } }] },
    crossref: { message: { items: [{ title: ['Museum visitors'], DOI: '10.1000/AB.1', volume: '4', type: 'journal-article' }, { title: ['Other'], type: 'book' }, { nothing: true }] } },
  };
  const fetchJson = vi.fn(async (url: string) => answers[/openalex|crossref/.exec(url)![0]]);
  const search = createScholarSearch({ providers: [openAlex, crossref], fetchJson, createId: () => `s${(count += 1)}`, now: () => 1 });
  const { citations } = await search.search({ query: '박물관 & visitors' });
  expect(citations).toMatchObject([{ title: 'Museum visitors', volume: '4', citedBy: 7, openAccess: true, abstract: 'Many visitors' }, { title: 'Other', kind: 'book' }]);
  expect(fetchJson.mock.calls[0]![0]).toContain('search=%EB%B0%95');
  expect((await search.search({ query: 'x', openAccessOnly: true })).citations).toHaveLength(1);
  fetchJson.mockImplementation(async (url) => { if (url.includes('crossref')) throw new Error('429'); return answers['openalex']; });
  expect(await search.search({ query: 'x' })).toMatchObject({ citations: [{}], failed: [{ provider: 'Crossref', reason: '429' }] });
  expect(isSameWork(english, korean)).toBe(false);
});
