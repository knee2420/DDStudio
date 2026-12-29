import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
import { chooseBlock, openEditor } from '../../../../../test/openEditor';

const drawing = () =>
  sampleServices({
    renderMath: (source, element) => {
      if (source.includes('\\틀림')) throw new Error('모르는 명령');
      element.textContent = `그림(${source})`;
    },
  });

test('/ 메뉴로 넣고, 바로 원문을 적는다', async () => {
  const opened = await openEditor('', { services: drawing() });
  await chooseBlock(opened.editor, '수식');
  await expect.element(page.getByRole('button', { name: /OK|확인/ })).toBeVisible();
  await userEvent.keyboard('x^2');
  await expect.poll(opened.markdown).toBe('$$\nx^2\n$$\n');
  await expect.element(page.getByText('그림(x^2)')).toBeVisible();
});

test('누르면 고친다. 틀리면 알려 주고 원문은 지킨다', async () => {
  const opened = await openEditor('$$\na\n$$\n', { services: drawing() });
  await userEvent.click(page.getByText('그림(a)'));
  await userEvent.keyboard('{Control>}a{/Control}\\틀림');
  await expect.element(page.getByText('모르는 명령')).toBeVisible();
  expect(opened.markdown()).toBe('$$\n\\틀림\n$$\n');
});
