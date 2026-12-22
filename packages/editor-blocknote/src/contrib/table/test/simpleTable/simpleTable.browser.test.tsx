import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { chooseBlock, openEditor } from '../../../../../test/openEditor';

test('/표: 표를 넣는다. Tab으로 다음 칸에 간다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, '표');
  await expect.poll(() => opened.container.querySelectorAll('tr').length).toBe(2);
  await userEvent.keyboard('이름{Tab}값');
  await expect.poll(() => opened.container.querySelectorAll('tr')[0].textContent).toBe('이름값');
});
