import { expect, test } from 'vitest';
import { addUrl, chooseBlock, openEditor } from '../../../../../test/openEditor';

test('화면에 띄운다. 파일에 적힌 재생 설정은 그대로 남는다', async () => {
  const opened = await openEditor(':::audio {src="소리.wav" controls preload="metadata"} :::\n');
  await expect.poll(() => opened.container.querySelectorAll('audio').length).toBe(1);
  expect(opened.markdown()).toBe(':::audio {src="소리.wav" controls preload="metadata"} :::\n');
});

test('/오디오: 주소로 넣는다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, '오디오');
  await addUrl('오디오 삽입', 'files/a.mp3');
  await expect.poll(opened.markdown).toMatch(/^:::audio \{src="files\/a.mp3".*\} :::\n$/);
});
