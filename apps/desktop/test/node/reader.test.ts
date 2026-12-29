import type { Piece } from 'contracts';
import { expect, it } from 'vitest';
import { findFigures, readSummary, summaryPrompt } from '../../src/sessions/contrib/reader/common/reader';
import { toWebUrl } from '../../src/workbench/contrib/webViewer/common/webViewer';
import { PlaceHistory } from '../../src/workbench/contrib/navigation/common/navigation';

const piece = (text: string, page = 1) => ({ pieceId: `${page}/${text}`, text, anchor: { kind: 'page', parts: [{ page, rects: [] }] } }) as unknown as Piece;

it('요약: 근거를 댄 줄만 싣는다', () => {
  const pieces = [piece('하나'), piece('둘', 2)];
  const sections = readSummary('# 핵심\n- 첫째 말 [2]\n- 근거 없는 말\n- 없는 번호 [9]\n# 빈 절\n군말', pieces);
  expect(sections.map(({ title, lines }) => [title, lines.map(({ text, quote }) => [text, quote])])).toEqual([['핵심', [['첫째 말', '둘']]]]);
});
it('요약: 길면 읽은 만큼을 말한다', () => {
  expect(summaryPrompt('글', [piece('가')]).coverage).toBe(1);
  const { coverage, prompt } = summaryPrompt('글', Array.from({ length: 100 }, () => piece('가'.repeat(1000))));
  expect(coverage).toBeGreaterThan(0.1);
  expect(coverage).toBeLessThan(0.5);
  expect(prompt.length).toBeLessThan(26_000);
});
it('그림과 표: 이름으로 시작하는 것만, 같은 이름은 한 번', () => {
  expect(findFigures([piece('그림 1. 방문자 수'), piece('그림 1에서 보듯'), piece('표 2-1 결과'), piece('그림이 좋다'), piece('Table 3: x')]).map(({ label }) => label)).toEqual(['그림 1', '표 2-1', 'Table 3']);
});
it('웹 주소만 연다', () => {
  expect(toWebUrl('example.com/a')).toBe('https://example.com/a');
  expect(toWebUrl('localhost:3000')).toBe('https://localhost:3000/');
  for (const bad of ['file:///C:/x', 'javascript:alert(1)', '두 낱말', '']) expect(toWebUrl(bad)).toBeNull();
});
it('뒤로·앞으로: 뒤로 갔다가 새로 가면 앞의 것은 버리고, 지운 문서는 빠진다', () => {
  const at = (uri: string) => ({ uri, sourceId: null, anchor: null });
  const history = new PlaceHistory();
  ['가', '나', '다'].forEach((uri) => history.visit(at(uri)));
  expect(history.move(-1)?.uri).toBe('나');
  history.visit(at('나'));
  expect(history.can(1)).toBe(true);
  history.visit(at('라'));
  expect(history.can(1)).toBe(false);
  history.forget(({ uri }) => uri === '나');
  expect(history.move(-1)?.uri).toBe('가');
});
