import { expect, test } from 'vitest';
import { addUrl, chooseBlock, openEditor } from '../../../../../test/openEditor';

test('화면에 띄운다', async () => {
  const opened = await openEditor(':::pdf {src="보고서.pdf"} :::\n');
  await expect.poll(() => opened.container.querySelectorAll('iframe').length).toBe(1);
  expect(opened.markdown()).toBe(':::pdf {src="보고서.pdf"} :::\n');
});

test('/PDF: 주소로 넣는다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, 'PDF');
  await addUrl('PDF 삽입', 'files/a.pdf');
  await expect.poll(opened.markdown).toBe(':::pdf {src="files/a.pdf"} :::\n');
});
