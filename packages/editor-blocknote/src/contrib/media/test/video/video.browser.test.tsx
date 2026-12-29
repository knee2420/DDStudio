import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { addUrl, chooseBlock, openEditor } from '../../../../../test/openEditor';

test('화면에 띄운다', async () => {
  const markdown = ':::youtube {src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" width="640" height="480" start="0"} :::\n\n:::video {src="영상.mp4"} :::\n';
  const opened = await openEditor(markdown);
  await expect.poll(() => opened.container.querySelectorAll('video').length).toBe(1);
  expect(opened.container.querySelectorAll('iframe')).toHaveLength(0);
  await userEvent.click(page.getByRole('button', { name: /^영상 열기/ }));
  await expect.poll(() => opened.container.querySelector('iframe')?.src).toContain('/embed/aqz-KE-bpKQ');
  expect(opened.markdown()).toBe(markdown);
});

test('/비디오: 파일 주소로 넣는다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, '비디오');
  await addUrl('비디오 삽입', 'files/a.mp4');
  await expect.poll(opened.markdown).toBe(':::video {src="files/a.mp4"} :::\n');
});

test('/YouTube: 보는 주소로 넣는다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, 'YouTube');
  await userEvent.fill(page.getByPlaceholder('주소'), 'https://youtu.be/aqz-KE-bpKQ');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe(':::youtube {src="https://youtu.be/aqz-KE-bpKQ" width="640" height="480" start="0"} :::\n');
});
