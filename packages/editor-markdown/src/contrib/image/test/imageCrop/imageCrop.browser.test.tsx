import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
import { openEditor } from '../../../../../test/openEditor';

test('원으로 오려 새 파일로 저장한다', async () => {
  const files: File[] = [];
  const services = sampleServices({ saveFile: async (file) => (files.push(file), 'files/crop.png') });
  const opened = await openEditor('![산](그림.png)\n', { services });
  await userEvent.click(page.getByRole('img', { name: '산' }));
  await userEvent.click(page.getByRole('button', { name: '자르기' }));
  await userEvent.click(page.getByRole('button', { name: '원', exact: true }));
  await userEvent.click(page.getByRole('button', { name: '적용' }));
  await expect.poll(opened.markdown).toBe('![산](files/crop.png)\n');

  // 모서리는 투명하고 가운데는 그림이다
  const bitmap = await createImageBitmap(files[0]);
  const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
  context.drawImage(bitmap, 0, 0);
  const alpha = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[3];
  expect([alpha(1, 1), alpha(bitmap.width / 2, bitmap.height / 2)]).toEqual([0, 255]);
});
