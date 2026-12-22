import { expect, test } from 'vitest';
import { editTable, reopened } from '../editTable';

const alignRight = (rows: number[]) =>
  editTable((_content, cells) => {
    for (const row of rows) cells[row][1].props.textAlignment = 'right';
    return {};
  });

test('열의 모든 셀을 맞추면 Markdown 표로 저장한다', () => {
  const saved = alignRight([0, 1]);
  expect(saved).toMatch(/\| --- \| -+: \|/);
  expect(reopened(saved)).toBe(saved);
});

test('셀 하나만 맞추면 HTML 표로 저장한다', () => {
  const saved = alignRight([1]);
  expect(saved).toContain('<td align="right">');
  expect(reopened(saved)).toBe(saved);
});
