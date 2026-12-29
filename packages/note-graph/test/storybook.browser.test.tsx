import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('점을 누르면 그 문서를 연다', async () => {
  close = openBook(App, 'playground');
  await expect.element(page.getByRole('img', { name: '문서 그래프' })).toBeVisible();
  const box = page.getByTestId('graph').element() as HTMLElement & { placeOf(id: string): { x: number; y: number } };
  await expect.poll(() => box.placeOf('조사')).not.toBeNull();
  const canvas = box.querySelector('canvas')!;
  const { left, top } = canvas.getBoundingClientRect();
  const { x, y } = box.placeOf('조사');
  for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { clientX: left + x, clientY: top + y, button: 0, bubbles: true }));
  await expect.element(page.getByTestId('current')).toMatchTextContent('조사');
});
