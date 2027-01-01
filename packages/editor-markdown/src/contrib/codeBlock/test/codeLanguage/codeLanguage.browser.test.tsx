import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('언어를 고르면 색이 입혀지고 저장된다', async () => {
  const opened = await openEditor('```\nconst a = 1;\n```\n');
  expect(opened.container.querySelector('.hljs-keyword')).toBeNull();
  await page.getByRole('combobox', { name: '언어' }).click();
  await page.getByRole('option', { name: 'javascript', exact: true }).click();
  await expect.poll(() => opened.container.querySelector('.hljs-keyword')?.textContent).toBe('const');
  expect(opened.markdown()).toBe('```javascript\nconst a = 1;\n```\n');
});
