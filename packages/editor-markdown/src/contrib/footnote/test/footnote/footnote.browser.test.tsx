import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

test('/각주: 비어 있는 번호를 넣고 내용 칸으로 간다', async () => {
  const opened = await openEditor('본문[^1]\n\n[^1]: 첫 각주\n');
  opened.cursorAfter('본문');
  await userEvent.keyboard(' /각주{Enter}');
  await userEvent.keyboard('새 각주');
  await expect.poll(opened.markdown).toBe('본문 [^2][^1]\n\n[^1]: 첫 각주\n\n[^2]: 새 각주\n');
});
