import { expect, test } from 'vitest';
import { addUrl, chooseBlock, openEditor } from '../../../../../test/openEditor';

const file = () => new File(['x'], '새 그림.png', { type: 'image/png' });

test('/이미지: 주소로 넣는다. 파일 이름이 대체 텍스트가 된다', async () => {
  const opened = await openEditor('');
  await chooseBlock(opened.editor, '이미지');
  await addUrl('이미지 삽입', 'https://example.com/a.png');
  await expect.poll(opened.markdown).toBe('![a.png](https://example.com/a.png)\n');
});

test('파일을 붙여 넣으면 앱에 저장하고 그 경로를 쓴다', async () => {
  const opened = await openEditor('글\n');
  opened.cursorAfter('글');
  opened.paste({}, [file()]);
  await expect.poll(opened.markdown).toBe('글\n\n![새 그림.png](<files/새 그림.png>)\n');
});
