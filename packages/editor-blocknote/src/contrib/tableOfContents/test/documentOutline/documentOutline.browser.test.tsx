import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { DocumentOutline } from '../../../../../src/react';
import { openEditor } from '../../../../../test/openEditor';

test('누르면 그 제목으로 간다', async () => {
  const opened = await openEditor('# 처음\n\n## 준비\n', { around: (editor) => <DocumentOutline editor={editor} /> });
  await userEvent.click(page.getByRole('navigation', { name: '목차' }).getByRole('button', { name: '준비' }));
  expect(opened.editor.state.selection.$from.parent.textContent).toBe('준비');
  await expect.element(page.getByRole('button', { name: '준비' })).toHaveAttribute('aria-current', 'location');
});
