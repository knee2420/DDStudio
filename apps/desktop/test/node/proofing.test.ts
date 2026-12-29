import { describe, expect, it } from 'vitest';
import { chunkBlocks, keepFindings, placeOf, proofBlocks, readFindings, type ProofRun } from '../../src/sessions/contrib/proofing/common/checks';

const TEXT = '# 글\n\n학생은 많아다.\n\n```ts\nconst a = 1;\n```\n\n반드시 성공한다.\n';
let count = 0;
const id = () => `f${(count += 1)}`;
const read = (answer: string, text = TEXT) => readFindings(answer, proofBlocks('글.md', text), text, id);
const line = (n: number, quote: string, fix: string | null) => JSON.stringify({ n, quote, problem: '까닭', fix });
const runOf = (text: string, findings: ProofRun['findings']): ProofRun => ({ runId: 'r', uri: '글.md', check: 'c', findings, seen: proofBlocks('글.md', text).map(({ hash }) => hash), ranAt: 1 });

describe('검토의 답 읽기', () => {
  it('문단에 적힌 글만 받고, 지어낸 인용과 없는 번호는 버린다', () => {
    const found = read([line(2, '많아다', '많았다'), line(2, '없는 말', 'x'), line(99, '많아다', 'x'), '설명하는 말'].join('\n'))!;
    expect(found.map(({ quote, fix }) => [quote, fix])).toEqual([['많아다', '많았다']]);
    expect(TEXT.slice(placeOf(TEXT, found[0]!)!.start).startsWith('많아다')).toBe(true);
  });
  it('「없음」은 빈 목록, 알아볼 수 없는 답은 null', () => {
    expect(read('없음')).toEqual([]);
    expect(read('잘 썼습니다.')).toBeNull();
  });
  it('코드는 살피지 않는다', () => {
    expect(proofBlocks('글.md', TEXT).map(({ text }) => text)).toEqual(['# 글', '학생은 많아다.', '반드시 성공한다.']);
  });
  it('긴 글은 나눠 묻고, 빠지는 문단이 없다', () => {
    const blocks = proofBlocks('글.md', Array.from({ length: 30 }, (_, index) => `${index} ${'가'.repeat(1000)}`).join('\n\n'));
    const chunks = chunkBlocks(blocks);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.flat()).toEqual(blocks);
  });
});

describe('다시 검토할 때', () => {
  const [typo, claim] = read([line(2, '많아다', '많았다'), line(3, '반드시', '대개')].join('\n'))!;
  it('그대로인 문단의 것은 남고, 고친 문단의 것은 떨어진다', () => {
    const next = TEXT.replace('반드시 성공한다', '늘 반드시 성공한다');
    expect(keepFindings(runOf(TEXT, [typo!, claim!]), proofBlocks('글.md', next), next)).toEqual([typo]);
  });
  it('넘긴 것은 문단이 바뀌어도 그 말이 있는 동안 남는다', () => {
    const ignored = { ...claim!, status: 'ignored' as const };
    const next = TEXT.replace('반드시 성공한다', '늘 반드시 성공한다');
    expect(keepFindings(runOf(TEXT, [ignored]), proofBlocks('글.md', next), next)).toEqual([ignored]);
    const gone = TEXT.replace('반드시 ', '');
    expect(keepFindings(runOf(TEXT, [ignored]), proofBlocks('글.md', gone), gone)).toEqual([]);
  });
});
