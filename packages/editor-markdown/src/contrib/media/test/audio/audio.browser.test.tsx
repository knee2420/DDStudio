import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('화면에 띄운다', async () => {
  const opened = await openEditor(':::audio {src="소리.wav" controls preload="metadata"} :::\n');
  await expect.poll(() => opened.container.querySelectorAll('audio').length).toBe(1);
  expect(opened.markdown()).toBe(':::audio {src="소리.wav" controls preload="metadata"} :::\n');
});

test('/오디오: 주소로 넣는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/오디오{Enter}');
  await userEvent.fill(page.getByLabelText('주소'), 'files/a.mp3');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe(':::audio {src="files/a.mp3" controls preload="metadata"} :::\n');
});
