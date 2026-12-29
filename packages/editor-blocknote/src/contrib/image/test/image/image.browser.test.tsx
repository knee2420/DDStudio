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

test('문장 안의 큰 이미지는 글 폭을 넘지 않고 비율을 지킨다. 작은 것은 키우지 않는다', async () => {
  const svg = (size: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size / 2}"/>`)}`;
  const { container } = await openEditor(`큰 것 ![큰](${svg(4000)}) 글\n\n작은 것 ![작은](${svg(40)}) 글\n`);
  const image = (alt: string) => container.querySelector<HTMLImageElement>(`.dd-inline-image[alt="${alt}"]`)!;
  await expect.poll(() => image('큰')?.naturalWidth).toBe(4000);
  const { width, height } = image('큰').getBoundingClientRect();
  expect(width).toBeLessThanOrEqual(image('큰').parentElement!.closest('.bn-inline-content')!.getBoundingClientRect().width + 1);
  expect(width / height).toBeCloseTo(2, 1);
  await expect.poll(() => image('작은').getBoundingClientRect().width).toBe(40);
});
