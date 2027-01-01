import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';
import type { CompareWords } from '../src/index';
import { contribViewExtensions, DocumentDiffView, PropertiesDiffView, type DiffPane, type DiffRow, type DocumentDiffViewProps } from '../src/react';

/** 빈칸으로 나눈 낱말을 앞뒤에서부터 견준다 */
const compareWords: CompareWords = (before, after) => {
  const [a, b] = [before, after].map((text) => text.split(/(?<=\s)/)) as [string[], string[]];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end += 1;
  const parts = [['same', a.slice(0, start)], ['removed', a.slice(start, a.length - end)], ['added', b.slice(start, b.length - end)], ['same', end ? a.slice(-end) : []]] as const;
  return parts.filter(([, words]) => words.length > 0).map(([kind, words]) => ({ kind, text: words.join('') }));
};
const row = (first: number, last = first, more: Partial<DiffRow> = {}): DiffRow => ({ lines: [first, last], change: null, tone: null, ...more });
const changed = (tone: DiffRow['tone'], change: string, first: number, last = first, other?: DiffRow['other']) => row(first, last, { tone, change, ...(other && { other }) });

async function show(panes: DiffPane[], props: Partial<DocumentDiffViewProps> = {}) {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  onTestFinished(() => {
    root.unmount();
    container.remove();
  });
  const extensions = contribViewExtensions();
  const render = (next: DiffPane[], more: Partial<DocumentDiffViewProps> = {}) => root.render(<DocumentDiffView panes={next} extensions={extensions} compareWords={compareWords} {...props} {...more} />);
  render(panes);
  await vi.waitFor(() => expect(container.querySelectorAll('[data-change]').length).toBeGreaterThan(0));
  await new Promise((resolve) => setTimeout(resolve, 80));
  const pane = (index: number) => container.querySelectorAll<HTMLElement>('.dd-diff-pane')[index]!;
  const topOf = (index: number, text: string) => [...pane(index).querySelectorAll('.bn-block-outer')].find((block) => block.textContent === text)!.getBoundingClientRect().top;
  return { container, render, pane, topOf };
}
const words = (root: Element, name: 'ins' | 'del') => [...root.querySelectorAll(name)].map((found) => found.textContent);

test('나란히: 바뀐 블록만 칠하고, 짝이 되는 블록은 같은 높이에서 시작한다', async () => {
  const long = '새로 쓴 아주 긴 문단. '.repeat(30).trim();
  const { pane, topOf } = await show([
    { markdown: '# 제목\n\n옛 문단\n\n사이\n\n지운 문단\n\n끝', rows: [row(1), changed('removed', 'a', 3, 3, { text: long, is: 'after' }), row(5), changed('removed', 'b', 7), row(9)] },
    { markdown: `# 제목\n\n${long}\n\n사이\n\n끝`, rows: [row(1), changed('added', 'a', 3, 3, { text: '옛 문단', is: 'before' }), row(5), null, row(7)] },
  ]);
  for (const text of ['제목', '사이', '끝']) expect(Math.abs(topOf(0, text) - topOf(1, text)), text).toBeLessThan(1.5);
  expect([...pane(0).querySelectorAll('[data-change]')].map((block) => (block as HTMLElement).dataset.change)).toEqual(['a', 'b']);
  // 상대편에만 있는 자리는 빗금이고, 줄 수가 달라 생긴 틈은 비어 있다
  expect([...pane(1).querySelectorAll('.dd-diff-gap')].map((gap) => gap.hasAttribute('data-empty'))).toEqual([true]);
  expect([...pane(0).querySelectorAll('.dd-diff-gap')].map((gap) => gap.hasAttribute('data-empty'))).toEqual([false]);
  expect(words(pane(0), 'del').join('')).toContain('옛');
  expect(words(pane(0), 'ins')).toEqual([]);
});

test('통합: 표는 바뀐 칸만, 코드는 지운 글자를 제자리에 보인다', async () => {
  const table = (value: string) => `| 이름 | 값 |\n| --- | --- |\n| 가 | ${value} |\n| 나 | 9 |`;
  const { container } = await show([
    {
      markdown: `${table('2')}\n\n\`\`\`ts\nconst a = 2\n\`\`\``,
      rows: [changed('modified', 't', 1, 4, { text: table('1'), is: 'before', gone: true }), changed('modified', 'c', 6, 8, { text: '```ts\nconst a = 1\n```', is: 'before', gone: true })],
    },
  ]);
  const cells = [...container.querySelectorAll('[data-diff-cell]')];
  expect(cells.map((cell) => cell.textContent)).toEqual(['12']);
  expect([words(cells[0]!, 'del'), words(cells[0]!, 'ins')]).toEqual([['1'], ['2']]);
  expect(container.querySelector('[data-content-type="codeBlock"] pre')!.textContent).toBe('const a = 12');
  expect(container.querySelector('table')).not.toBeNull();
});

test('콜아웃은 안의 문단만, 여는 줄이 바뀌면 상자만 두른다. 닫힌 탭과 토글도 안이 바뀌었으면 펼친다', async () => {
  const markdown = [':::callout {type="note"}', '첫 문단', '', '둘째', ':::', '', ':::tabs', ':::tab {title="하나"}', '', '가', '', ':::', '', ':::tab {title="둘"}', '', '나', '', ':::', '', ':::', '', '<details>', '<summary>접힘</summary>', '', '안의 글', '', '</details>'].join('\n');
  const { container } = await show([{ markdown, rows: [changed('modified', 'frame', 1), row(2), changed('added', 'inside', 4), changed('added', 'tab', 16), changed('added', 'toggle', 25)] }]);
  const at = (change: string) => container.querySelector<HTMLElement>(`[data-change="${change}"]`)!;
  expect(at('frame').hasAttribute('data-diff-frame')).toBe(true);
  expect(at('inside').textContent).toBe('둘째');
  for (const change of ['tab', 'toggle']) expect(at(change).getBoundingClientRect().height, change).toBeGreaterThan(0);
});

test('단추는 변경 옆에 늘 보이고 서로 겹치지 않는다. 고른 변경에는 테두리가 생긴다', async () => {
  const pane: DiffPane = { markdown: '- 하나\n- 둘\n- 셋', rows: [changed('added', '1', 1), changed('added', '2', 2), changed('added', '3', 3)] };
  const { container, render } = await show([pane], { action: (change) => <button style={{ height: 40 }}>{change}</button> });
  const boxes = [...container.querySelectorAll('.dd-diff-action')].map((element) => element.getBoundingClientRect());
  expect(boxes).toHaveLength(3);
  expect(boxes.slice(1).every(({ top }, index) => top >= boxes[index]!.bottom)).toBe(true);
  render([pane], { current: '2' });
  await expect.poll(() => container.querySelector('[data-current]')?.textContent).toBe('둘');
});

test('글이 바뀌면 화면을 새로 열지 않고 그 자리에서 고친다. 자리가 없는 변경은 알린다', async () => {
  const onMissing = vi.fn();
  const { container, render } = await show([{ markdown: '하나\n\n둘', rows: [row(1), changed('added', 'a', 3)] }], { onMissing });
  const before = container.querySelector('.bn-editor');
  render([{ markdown: '하나\n\n둘\n\n셋\n\n[a]: https://a.example\n[a]: https://b.example', rows: [row(1), row(3), changed('added', 'b', 5), changed('added', 'none', 40)] }]);
  await expect.poll(() => container.querySelector('[data-change="b"]')?.textContent).toBe('셋');
  expect(container.querySelector('.bn-editor')).toBe(before);
  expect(container.querySelector('[data-change="a"]')).toBeNull();
  expect(onMissing).toHaveBeenLastCalledWith(['none']);
});

test('속성은 원래 줄 그대로이고 바뀐 줄에만 색이 있다', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  onTestFinished(() => (root.unmount(), container.remove()));
  root.render(
    <PropertiesDiffView
      current="property:tags"
      rows={[
        { name: '완료', value: true, change: null, tone: null },
        { name: 'tags', value: ['가', '나'], change: 'property:tags', tone: 'added' },
        null,
      ]}
    />,
  );
  await expect.poll(() => container.querySelectorAll('.dd-property').length).toBe(3);
  expect(container.querySelector('.dd-property [role="checkbox"]')).toMatchObject({ ariaChecked: 'true', ariaDisabled: 'true' });
  expect([...container.querySelectorAll('.dd-property-chip')].map((chip) => chip.textContent)).toEqual(['가', '나']);
  expect([...container.querySelectorAll('[data-diff]')].map((line) => (line as HTMLElement).dataset.change)).toEqual(['property:tags']);
  expect(container.querySelector('[data-current]')).not.toBeNull();
});
