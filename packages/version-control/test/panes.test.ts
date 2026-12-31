import { expect, it } from 'vitest';
import { propertyPanes, textPanes, type TextBody } from '../src/index';
import { workspaceAfter, workspaceBefore } from '../dev/samples';
import { reviewOne } from './helpers';

const panes = (before: string, after: string, layout: 'split' | 'unified', fits = () => true) => {
  const { review } = reviewOne('a.md', before, after);
  const body = review.body as TextBody;
  return { body, shown: textPanes(body, review.changes, layout, fits) };
};
const linesAt = (markdown: string, [first, last]: [number, number]) => markdown.replaceAll('\r\n', '\n').split('\n').slice(first - 1, last).join('\n');
const PLAN = '기획/제품 요구사항.md';
const [OLD, NEW] = [workspaceBefore[PLAN] as string, workspaceAfter[PLAN] as string];

it('나란히: 두 화면의 같은 차례끼리 짝이고, 줄 번호가 그 블록을 가리킨다', () => {
  const { body, shown: [left, right] } = panes(OLD, NEW, 'split');
  expect(left!.rows).toHaveLength(right!.rows.length);
  body.rows.forEach((row, at) => {
    expect(left!.rows[at] === null).toBe(row.before === null);
    if (row.before) expect(linesAt(left!.markdown, left!.rows[at]!.lines)).toBe(row.before.text);
    if (row.after) expect(linesAt(right!.markdown, right!.rows[at]!.lines)).toBe(row.after.text);
  });
  expect(new Set(left!.rows.flatMap((row) => row?.tone ?? []))).not.toContain('added');
});

it.each([['낱말로 겹침', () => true], ['둘 다 보임', () => false]])('통합(%s): 새 글은 하나도 빠지지 않고, 줄 번호가 옛 블록과 새 블록을 가리킨다', (_, fits) => {
  const { body, shown: [pane] } = panes(OLD, NEW, 'unified', fits);
  const afters = body.rows.flatMap(({ after }) => after ?? []);
  const kept = pane!.rows.filter((row) => row!.tone !== 'removed');
  expect(kept.map((row) => linesAt(pane!.markdown, row!.lines))).toEqual(afters.map(({ text }) => text));
  const gone = pane!.rows.filter((row) => row!.tone === 'removed').map((row) => linesAt(pane!.markdown, row!.lines));
  const wanted = body.rows.filter((row) => row.before && (!row.after || (!fits() && row.change !== null && !row.before.part))).map((row) => row.before!.text);
  expect(gone).toEqual(wanted);
});

it('지운 문단은 앞뒤 문단과 빈 줄로 떨어지고, 지운 항목은 목록에 그대로 이어진다', () => {
  expect(panes('가\n\n나\n\n다\n', '가\n\n다\n', 'unified').shown[0]!.markdown).toBe('가\n\n나\n\n다\n');
  expect(panes('- 가\n- 나\n- 다\n', '- 가\n- 다\n', 'unified').shown[0]!.markdown).toBe('- 가\n- 나\n- 다\n');
  expect(panes('나나나\n\n다\n', '다\n', 'unified').shown[0]!.markdown).toBe('나나나\n\n다\n');
  expect(panes('가\r\n\r\n나나나\r\n', '가\r\n', 'unified').shown[0]!.markdown).toBe('가\n\n나나나\n');
});

it('새 문서와 지운 문서는 한쪽만 통째로 칠한다', () => {
  const { review } = reviewOne('a.md', '---\na: 1\n---\n\n글\n', '');
  expect(review.changes[0]!.kind).toBe('removed');
  const body: TextBody = { type: 'document', before: '', after: '글\n', inline: () => [], properties: [{ key: 'a', change: null, after: 1 }], rows: [{ change: null, before: null, after: { kind: 'paragraph', text: '글', startLine: 1, endLine: 1 } }] };
  expect(textPanes(body, [], 'split', () => true).map((pane) => pane.rows)).toEqual([[null], [{ lines: [1, 1], change: null, tone: 'added' }]]);
  expect(propertyPanes(body, 'unified')).toEqual([[{ name: 'a', side: 'after', value: 1, change: null, tone: 'added' }]]);
});

it('속성은 나란히면 자리가 맞고, 통합이면 고친 것의 옛 값과 새 값이 이어진다', () => {
  const body = panes('---\na: 1\nb: 2\n---\n', '---\na: 3\nc: 4\n---\n', 'split').body;
  const names = (layout: 'split' | 'unified') => propertyPanes(body, layout).map((rows) => rows.map((row) => row && `${row.name}=${String(row.value)}:${row.tone}`));
  expect(names('split')).toEqual([['a=1:removed', 'b=2:removed', null], ['a=3:added', null, 'c=4:added']]);
  expect(names('unified')).toEqual([['a=1:removed', 'a=3:added', 'b=2:removed', 'c=4:added']]);
});

it.each(['개발/설정.json', '기획/첫 화면.outline', PLAN])('원문에서도 변경마다 줄을 안다: %s', (path) => {
  const [before, after] = [workspaceBefore[path] as string, workspaceAfter[path] as string];
  const { review } = reviewOne(path, before, after);
  expect(new Set(review.lines.map(({ change }) => change))).toEqual(new Set(review.changes.filter(({ target }) => target !== 'format').map(({ id }) => id)));
  for (const { change: id, side, line } of review.lines) {
    const change = review.changes.find((one) => one.id === id)!;
    if (change.target === 'block' || id === 'title') continue;
    const text = (side === 'after' ? after : before).split('\n')[line - 1]!;
    const name = change.target === 'node' ? JSON.stringify(change.label) : change.label.split(/[.[]/).at(-1)!.replace(']', '');
    expect(change.target === 'value' && /^\d+$/.test(name) ? name : text).toContain(name);
  }
});
