import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';

test('코드 안의 ```가 울타리를 깨지 않는다', () => {
  const markdown = '````md\n```js\n1\n```\n````\n';
  expect(editMarkdown(markdown, () => {})).toBe(markdown);
});
