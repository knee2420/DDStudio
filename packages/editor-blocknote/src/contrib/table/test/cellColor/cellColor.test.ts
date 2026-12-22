import { expect, test } from 'vitest';
import { editTable, reopened, TABLE } from '../editTable';

const paint = (color: string, markdown?: string) =>
  editTable((_content, cells) => {
    cells[1][1].props.backgroundColor = color;
    return {};
  }, markdown);

test('셀의 배경색을 입히고 없앤다', () => {
  const colored = paint('yellow');
  expect(colored).toContain('<td data-color="yellow">');
  expect(reopened(colored)).toBe(colored);
  expect(paint('default', colored)).toBe(TABLE);
});
