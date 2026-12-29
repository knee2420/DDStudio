import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
import { openEditor } from '../../../../../test/openEditor';
import markdown from './roundtrip.md?raw';

test('수식은 그린 모양으로, 커서를 두면 원문으로 보인다', async () => {
  const services = Object.assign(sampleServices(), { renderMath: (source: string, element: HTMLElement) => void (element.textContent = `그림(${source.length})`) });
  const { container, editor, markdown: saved } = await openEditor(markdown, { services });
  await expect.element(page.getByText('그림(3)')).toBeVisible();
  expect(container.querySelectorAll('.dd-rendered')).toHaveLength(2);
  expect(container.querySelector('span.dd-notation-source')?.textContent).toBe('$x^2$');
  editor.commands.focus();
  editor.commands.setTextSelection(6);
  await expect.poll(() => container.querySelector('span.dd-notation-source')).toBeNull();
  expect(saved()).toBe(markdown);
});

test('주석은 읽기만 할 때 보이지 않고, 블록의 이름은 숨는다', async () => {
  const { container } = await openEditor(markdown, { editable: false });
  await expect.poll(() => container.querySelectorAll('.dd-comment').length).toBe(2);
  for (const comment of container.querySelectorAll('.dd-comment')) expect(getComputedStyle(comment).display).toBe('none');
  expect(getComputedStyle(container.querySelector('.dd-block-id')!).fontSize).toBe('0px');
});
