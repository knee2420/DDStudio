import type { Claim, CompareItem, Mark, Verdict } from 'contracts';
import { plain } from '../../../marks/common/placeMark';
import { pageOf, type Viewing } from '../../../sources/common/sourceHost';

/** 글에 든 숫자들. 「1,240」과 「1240」은 같은 것으로 본다 */
export const numbersIn = (text: string): string[] => [...text.normalize('NFKC').matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(([number]) => number.replaceAll(',', '').replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''));
/** 앞의 숫자 가운데 뒤의 글에 없는 것 */
export const missingNumbers = (text: string, within: string): string[] => {
  const known = new Set(numbersIn(within));
  return numbersIn(text).filter((number) => !known.has(number));
};

const NEEDS_MARKS: readonly Verdict['result'][] = ['supported', 'partial', 'opposed', 'conflicting'];

/**
 * 판정을 받아도 되는지 본다. 뜻이 맞는지는 보지 않는다. 지어낸 것을 거를 뿐이다.
 * 이 에이전트가 그 쪽을 열었는지, 마킹이 그 원문의 것인지, 숫자가 짚은 글에 있는지, 빈 항목이 없는지
 */
export function checkVerdict({ verdict, claim, viewings, marks, agentId, taskId }: { verdict: Verdict; claim: Claim; viewings: readonly Viewing[]; marks: readonly Mark[]; agentId: string; taskId: string }): CompareItem[] {
  const problems: CompareItem[] = [];
  const wrong = (label: string, note: string, refs: CompareItem['refs'] = []) => problems.push({ label, refs, target: null, ok: false, note });

  const opened = viewings.filter((viewing) => viewing.agentId === agentId && viewing.taskId === taskId);
  if (verdict.viewingIds.length !== viewings.length) wrong('열람', '없는 열람 번호가 있습니다');
  if (opened.length !== viewings.length) wrong('열람', '이 에이전트가 연 것이 아닙니다. 원문을 직접 여세요');
  if (verdict.result !== 'not_found' && verdict.result !== 'not_viewed' && opened.length === 0) wrong('열람', '원문을 열지 않았습니다');

  if (verdict.markIds.length !== marks.length) wrong('마킹', '없는 마킹 번호가 있습니다');
  for (const mark of marks) {
    const pages = mark.anchor.kind === 'page' ? mark.anchor.parts.map((part) => part.page) : mark.pieceIds.map((pieceId) => pageOf({ pieceId, anchor: mark.anchor }));
    const seen = opened.some((viewing) => viewing.sourceId === mark.sourceId && pages.every((page) => viewing.pages.includes(page)));
    if (!seen) wrong('마킹', '연 원문의 것이 아닌 마킹입니다', [{ kind: 'mark', id: mark.markId }]);
    if (mark.state === 'lost') wrong('마킹', '자리를 잃은 마킹입니다. 다시 짚으세요', [{ kind: 'mark', id: mark.markId }]);
  }
  if (NEEDS_MARKS.includes(verdict.result) && marks.length === 0) wrong('마킹', '짚은 근거 없이는 이 판정을 할 수 없습니다');
  if (verdict.result === 'conflicting' && new Set(marks.map((mark) => mark.sourceId)).size < 2) wrong('마킹', '자료끼리 다르다고 하려면 자료 둘을 짚어야 합니다');

  const quotes = marks.map((mark) => `${mark.quote} ${mark.fields.map((field) => field.value ?? '').join(' ')}`).join(' ');
  for (const comparison of verdict.comparisons) {
    const name = comparison.name.trim() || '이름 없는 항목';
    if (!comparison.name.trim() || !comparison.claimSays.trim()) wrong(name, '빈 항목이 있습니다');
    const notInClaim = missingNumbers(comparison.claimSays, `${claim.text} ${claim.quote}`);
    if (notInClaim.length > 0) wrong(name, `주장에 없는 숫자입니다: ${notInClaim.join(', ')}`);
    if (comparison.sourceSays === null) {
      if (comparison.same) wrong(name, '원문에 없는데 같다고 했습니다');
      continue;
    }
    const notInSource = missingNumbers(comparison.sourceSays, quotes);
    if (notInSource.length > 0) wrong(name, `짚은 글에 없는 숫자입니다: ${notInSource.join(', ')}`);
    if (comparison.same && comparison.how === null && missingNumbers(comparison.claimSays, comparison.sourceSays).length > 0) wrong(name, '숫자가 다른데 같다고 했습니다. 셈한 방법(how)을 적으세요');
  }
  if (NEEDS_MARKS.includes(verdict.result)) {
    if (verdict.comparisons.length === 0) wrong('견줌', '무엇을 견주었는지 없습니다');
    for (const blank of claim.blanks) if (!verdict.comparisons.some((comparison) => plain(comparison.name) === plain(blank.name))) wrong(blank.name, '주장의 이 빈칸을 견주지 않았습니다');
  }
  if (verdict.result === 'supported' && verdict.comparisons.some((comparison) => !comparison.same)) wrong('견줌', '다른 항목이 있으면 「뒷받침됨」이 될 수 없습니다. 「일부만 맞음」인지 보세요');
  if (!verdict.reason.trim()) wrong('까닭', '한 줄 까닭이 비었습니다');
  return problems;
}
