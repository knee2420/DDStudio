import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const file = () => new File(['x'], '새 그림.png', { type: 'image/png' });

test('/이미지: 주소로 넣는다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('/이미지{Enter}');
  await userEvent.fill(page.getByLabelText('주소'), 'https://example.com/a.png');
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe('![](https://example.com/a.png)\n');
});

test('파일을 붙여 넣으면 앱에 저장하고 그 경로를 쓴다', async () => {
  const opened = await openEditor('글\n');
  opened.cursorAfter('글');
  opened.paste({}, [file()]);
  await expect.poll(opened.markdown).toBe('글\n\n![](<files/새 그림.png>)\n');
});

test('![설명](주소)를 다 치면 이미지가 된다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('![[산](a.png)');
  await expect.poll(() => opened.container.querySelector('.dd-image img')?.getAttribute('alt')).toBe('산');
});
