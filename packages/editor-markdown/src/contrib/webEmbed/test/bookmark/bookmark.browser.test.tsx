import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { openEditor } from '../../../../../test/openEditor';

test('주소를 넣으면 앱이 읽은 제목과 설명이 붙는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/북마크{Enter}');
  await userEvent.fill(page.getByLabelText('주소'), 'https://example.com/a?b=1&c=2');
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByText('example.com의 제목')).toBeVisible();
  const saved = opened.markdown();
  expect(saved).toContain(':::bookmark {url="https://example.com/a?b=1&c=2" title="example.com의 제목"');
  expect(editMarkdown(saved, () => {})).toBe(saved);
});

test('웹 주소가 아니면 열 수 없다', async () => {
  const opened = await openEditor(':::bookmark {url="javascript:alert(1)" title="나쁜 주소"} :::\n');
  expect(opened.container.querySelector('.dd-bookmark')?.hasAttribute('href')).toBe(false);
});
