import { expect, test } from 'vitest';
import { chooseBlock, openEditor } from '../../../../../test/openEditor';

test('웹 페이지를 띄운다. 웹 주소가 아니면 띄우지 않는다', async () => {
  const opened = await openEditor(':::embed {url="https://example.com"} :::\n\n:::embed {url="javascript:alert(1)"} :::\n');
  await expect.poll(() => [...opened.container.querySelectorAll('iframe')].map((frame) => frame.src)).toEqual(['https://example.com/']);
});
