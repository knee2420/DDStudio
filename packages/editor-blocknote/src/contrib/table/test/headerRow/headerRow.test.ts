import { expect, test } from 'vitest';
import { editTable, TABLE } from '../editTable';

test('행 제목을 끄면 HTML 표로, 켜면 다시 Markdown 표로 저장한다', () => {
  const plain = editTable(() => ({ headerRows: 0 }));
  expect(plain).toMatch(/^<table>/);
  expect(plain).not.toContain('<th');
  expect(editTable(() => ({ headerRows: 1 }), plain)).toBe(TABLE);
});
