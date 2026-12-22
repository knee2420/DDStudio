import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('언어를 고르면 색이 입혀지고 저장된다', async () => {
  const opened = await openEditor('```\nconst a = 1;\n```\n');
  const colored = () => opened.container.querySelectorAll('code .shiki').length;
  expect(colored()).toBe(0);
  await userEvent.selectOptions(opened.container.querySelector('select')!, 'javascript');
  await expect.poll(colored).toBeGreaterThan(0);
  expect(opened.markdown()).toBe('```javascript\nconst a = 1;\n```\n');
});
