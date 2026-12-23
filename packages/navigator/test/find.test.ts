import { expect, it, vi } from 'vitest';
import { createQueryStore, findInText, highlightLabel, rankItems } from '../src/index';

const items = ['회의록.md', 'release-notes.md', 'notes.md', '설정'].map((label) => ({ id: label, label }));
const names = (query: string) => rankItems(query, items).map((item) => item.label);

it('앞에서 맞는 것, 낱말이 맞는 것, 흩어진 것 차례로 보인다', () => {
  expect(names('notes')).toEqual(['notes.md', 'release-notes.md']);
  expect(names('rlnt')).toEqual(['release-notes.md']);
  expect(names('없는말')).toEqual([]);
  expect(names('')).toHaveLength(4);
});

it('자모로 풀린 한글 이름도 찾고 강조한다', () => {
  const label = '회의록.md'.normalize('NFD');
  expect(rankItems('의록', [{ id: 'x', label }])).toHaveLength(1);
  expect(highlightLabel('의록', label)).toEqual([[1, 3]]);
});

it('숨은 말로 찾으면 강조하지 않는다', () => {
  const theme = { id: 't', label: '테마', keywords: ['dark'] };
  expect(rankItems('dark', [theme])).toEqual([theme]);
  expect(highlightLabel('dark', '테마')).toEqual([]);
});

it('줄 번호와 자리를 찾고 긴 줄은 줄인다', () => {
  expect(findInText('a\r\nB b\nc', { text: 'b', caseSensitive: false })).toEqual([{ line: 2, text: 'B b', ranges: [[0, 1], [2, 3]] }]);
  expect(findInText('B b', { text: 'b', caseSensitive: true })[0]?.ranges).toEqual([[2, 3]]);
  const [match] = findInText(`${'가'.repeat(5000)}찾음${'나'.repeat(5000)}`, { text: '찾음', caseSensitive: false });
  expect(match!.text.length).toBeLessThanOrEqual(240);
  expect(match!.text.slice(...match!.ranges[0]!)).toBe('찾음');
  expect(findInText('İ b', { text: 'b', caseSensitive: false })[0]?.ranges).toEqual([[2, 3]]);
});

it('새로 물으면 앞의 요청을 취소하고 늦은 답을 버린다', async () => {
  vi.useFakeTimers();
  const store = createQueryStore((ms: number) => new Promise<number>((resolve) => setTimeout(() => resolve(ms), ms)));
  store.ask(100);
  store.ask(10);
  await vi.advanceTimersByTimeAsync(200);
  expect(store.getState()).toMatchObject({ status: 'ready', result: 10 });
  store.ask(50);
  store.clear();
  await vi.advanceTimersByTimeAsync(200);
  expect(store.getState().status).toBe('idle');
  vi.useRealTimers();
});

it('입력을 멈출 때까지 기다렸다가 한 번만 묻는다', async () => {
  vi.useFakeTimers();
  const run = vi.fn((query: string) => query);
  const store = createQueryStore(run, { delayMs: 100 });
  for (const query of ['ㅊ', '출', '출시']) store.ask(query);
  await vi.advanceTimersByTimeAsync(100);
  expect(run.mock.calls.map(([query]) => query)).toEqual(['출시']);
  vi.useRealTimers();
});
