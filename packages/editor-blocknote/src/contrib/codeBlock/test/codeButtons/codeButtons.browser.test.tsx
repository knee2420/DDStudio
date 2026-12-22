import { expect, test } from 'vitest';
import { openEditor } from '../../../../../test/openEditor';

test('BlockNote의 코드 블록에는 언어 선택만 있다', async () => {
  const opened = await openEditor('```js\nconst a = 1;\n```\n');
  const code = opened.container.querySelector('[data-content-type="codeBlock"]')!;
  expect(code.querySelectorAll('select')).toHaveLength(1);
  expect(code.querySelectorAll('button')).toHaveLength(0);
});
