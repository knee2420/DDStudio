import { createCitations, parseNames, type NewCitation } from 'citation-manager';
import { Citation } from 'contracts';
import { describe, expect, it } from 'vitest';
import { citationLink, readCitationLinks, restyle, writeReferences } from '../../src/workbench/contrib/citations/common/citationLinks';
import { newCitationExtra } from '../../src/workbench/contrib/citations/common/citations';

let count = 0;
const { create } = createCitations<Citation>({ createId: () => `c${(count += 1)}`, now: () => 1, extra: newCitationExtra });
const of = (id: string, given: NewCitation): Citation => ({ ...create(given), citationId: id });
const english = of('smith', { kind: 'article', title: 'Museum visitors', authors: parseNames('Smith, John A.; Lee, Ann'), year: 2015, venue: 'Tourism', volume: '4', issue: '2', pages: '10-20', doi: 'https://doi.org/10.1000/AB.1' });
const korean = of('bae', { kind: 'book', title: '미술관의 하루', authors: parseNames('배재훈, 김철수, 이영희'), year: 2020, venue: '망고출판' });
const nobody = of('web', { kind: 'web', title: 'Opening hours', url: 'https://example.com' });
const all = new Map([english, korean, nobody].map((citation) => [citation.citationId, citation]));

it('만든 서지가 저장할 모양에 맞는다', () => expect(Citation.parse(english)).toEqual(english));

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
