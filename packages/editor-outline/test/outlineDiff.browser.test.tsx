import 'design-kit/tokens/tokens.css';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';
import type { OutlineNode } from '../src/core';
import { OutlineDiffView, type CompareText, type OutlineDiffRow, type OutlineDiffViewProps } from '../src/react';

/** 앞뒤의 같은 글자를 뺀 가운데만 다르다고 본다 */
const compareText: CompareText = (a, b) => {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  const parts = [{ kind: 'same', text: a.slice(0, start) }, { kind: 'removed', text: a.slice(start, a.length - end) }, { kind: 'added', text: b.slice(start, b.length - end) }, { kind: 'same', text: a.slice(a.length - end) }] as const;
  return parts.filter(({ text }) => text);
};
const node = (text: string, more: Partial<OutlineNode> = {}): OutlineNode => ({ id: text, text, children: [], ...more });
const row = (id: string, tone: OutlineDiffRow['tone'], before: OutlineNode | null, after: OutlineNode | null, more: Partial<OutlineDiffRow> = {}): OutlineDiffRow => ({ id, depth: 0, change: tone && `node:${id}`, tone, before, after, ...more });

async function show(props: Pick<OutlineDiffViewProps, 'rows' | 'layout'> & Partial<OutlineDiffViewProps>) {
  const container = document.body.appendChild(document.createElement('div'));
  container.style.cssText = 'height: 300px; width: 800px; overflow: auto';
  const root = createRoot(container);
  onTestFinished(() => (root.unmount(), container.remove()));
  root.render(<OutlineDiffView compareText={compareText} {...props} />);
  await vi.waitFor(() => expect(container.querySelector('.dd-outline-row')).not.toBeNull());
  const cells = (change: string) => [...container.querySelectorAll<HTMLElement>(`.dd-outline-diff-cell[data-change="${change}"]`)];
  return { container, cells };
}
const texts = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.textContent);

test('나란히: 줄마다 앞뒤가 같은 높이에 있고, 없는 쪽은 비운다. 링크와 굵은 글의 모양이 남는다', async () => {
  const { container, cells } = await show({
    layout: 'split',
    rows: [row('같음', null, node('같음'), node('같음')), row('a', 'modified', node('**굵게** [[문서]] 하나'), node('**굵게** [[문서]] 둘')), row('b', 'added', null, node('새 줄')), row('c', 'removed', node('지운 줄'), null)],
  });
  const [before, after] = cells('node:a') as [HTMLElement, HTMLElement];
  expect([before.dataset.diff, after.dataset.diff]).toEqual(['removed', 'added']);
  expect([texts(before, 'del'), texts(after, 'ins')]).toEqual([['하나'], ['둘']]);
  expect([texts(after, 'strong'), texts(after, '.dd-outline-link')]).toEqual([['굵게'], ['문서']]);
  expect(before.getBoundingClientRect().top).toBe(after.getBoundingClientRect().top);
  expect(container.querySelectorAll('.dd-outline-diff-empty')).toHaveLength(2);
  expect(container.querySelector('[contenteditable]')).toBeNull();
});

test('통합: 글과 노트는 한 줄에 겹치고, 종류나 완료가 달라지면 두 줄로 보인다', async () => {
  const { cells } = await show({
    layout: 'unified',
    rows: [
      row('a', 'modified', node('값 1', { note: '옛 노트' }), node('값 2', { note: '새 노트' })),
      row('b', 'modified', node('할 일', { nodeType: 'todo' }), node('할 일', { nodeType: 'todo', isCompleted: true })),
      row('c', 'moved', node('옮김'), node('옮김'), { movedFrom: 'A → B' }),
      row('d', 'removed', node('지움'), null),
    ],
  });
  expect(cells('node:a')).toHaveLength(1);
  expect([texts(cells('node:a')[0]!, 'del'), texts(cells('node:a')[0]!, 'ins')]).toEqual([['1', '옛'], ['2', '새']]);
  expect(cells('node:b').map((cell) => [cell.dataset.diff, cell.querySelector('[role="checkbox"]')!.getAttribute('aria-checked')])).toEqual([['removed', 'false'], ['added', 'true']]);
  expect(cells('node:c').at(-1)!.textContent).toContain('A → B');
  expect(cells('node:d')[0]!.dataset.diff).toBe('removed');
});

test('제목은 받은 앞뒤 값 그대로 견주고, 단추는 변경마다 하나씩 보인다', async () => {
  const { container } = await show({ layout: 'split', title: { change: 'title', before: 'A → B', after: 'A → C' }, rows: [row('a', 'added', null, node('새 줄'))], action: (change) => <button>{change}</button> });
  expect(texts(container, '.dd-outline-diff-title')).toEqual(['A → B', 'A → C']);
  expect(texts(container, '.dd-outline-diff-action button')).toEqual(['title', 'node:a']);
});

test('줄이 많아도 보이는 것만 그리고, 그리지 않은 변경으로도 찾아갈 수 있다. 그림과 링크는 앱에 부탁한다', async () => {
  const openLink = vi.fn();
  const rows = Array.from({ length: 3000 }, (_, index) => row(`${index}`, index === 2900 ? 'added' : null, index === 2900 ? null : node(`항목 ${index}`), index === 2900 ? node('[[먼 곳]]', { file: { target: '그림.png' } }) : node(`항목 ${index}`)));
  const { container, cells } = await show({ layout: 'unified', rows, host: { openLink, files: { resolveUrl: () => 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', open: () => undefined, pick: async () => null, importFiles: async () => [] } } });
  expect(container.querySelectorAll('.dd-outline-row').length).toBeLessThan(80);
  container.querySelector('[data-change="node:2900"]')!.scrollIntoView({ block: 'center' });
  await expect.poll(() => cells('node:2900').length).toBe(1);
  const box = cells('node:2900')[0]!.getBoundingClientRect();
  const view = container.getBoundingClientRect();
  expect(box.top >= view.top && box.bottom <= view.bottom).toBe(true);
  expect(cells('node:2900')[0]!.querySelector('img')).not.toBeNull();
  cells('node:2900')[0]!.querySelector<HTMLElement>('.dd-outline-link')!.click();
  expect(openLink).toHaveBeenCalledWith('먼 곳');
});
