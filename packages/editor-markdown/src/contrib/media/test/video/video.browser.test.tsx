import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('화면에 띄운다', async () => {
  const opened = await openEditor(':::youtube {src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" width="640" height="480" start="0"} :::\n\n:::video {src="영상.mp4"} :::\n');
  await expect.poll(() => opened.container.querySelectorAll('iframe, video').length).toBe(2);
  expect(opened.markdown()).toBe(':::youtube {src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" width="640" height="480" start="0"} :::\n\n:::video {src="영상.mp4"} :::\n');
});

test('/동영상: YouTube 주소로 넣는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/동영상{Enter}');
  await userEvent.fill(page.getByLabelText('주소'), 'https://youtu.be/aqz-KE-bpKQ');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe(':::youtube {src="https://youtu.be/aqz-KE-bpKQ" width="640" height="480" start="0"} :::\n');
});

test('/동영상: YouTube가 아닌 웹 영상은 임베드로 넣는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/동영상{Enter}');
  await userEvent.fill(page.getByLabelText('주소'), 'https://vimeo.com/76979871');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe(':::embed {url="https://vimeo.com/76979871"} :::\n');
});
