import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('짚은 단추를 누르면 넘어가고, 없는 단추는 지나간다', async () => {
  close = openBook(App, 'playground');
  await page.getByRole('button', { name: '안내 시작' }).click();
  await expect.element(page.getByRole('dialog', { name: '처음 안내: 반갑습니다' })).toBeVisible();
  await page.getByRole('button', { name: '다음' }).click();
  await expect.element(page.getByRole('dialog', { name: '처음 안내: 파일' })).toBeVisible();
  await userEvent.keyboard('{ArrowRight}');
  await expect.element(page.getByRole('dialog', { name: '처음 안내: 새 문서' })).toBeVisible();
  // 덮인 채로도 짚은 단추는 눌린다
  await page.getByRole('button', { name: '새 문서' }).click();
  await expect.element(page.getByRole('dialog', { name: '처음 안내: 끝' })).toBeVisible();
  await page.getByRole('button', { name: '마치기' }).click();
  await expect.element(page.getByRole('status')).toHaveTextContent('새 문서를 누름 · 다 봄');
});
it('이전으로 갈 때도 없는 단추는 지나가고, Esc는 그만둔다', async () => {
  close = openBook(App, 'playground');
  await page.getByRole('button', { name: '안내 시작' }).click();
  for (const key of ['{ArrowRight}', '{ArrowRight}']) await userEvent.keyboard(key);
  await expect.element(page.getByRole('dialog', { name: '처음 안내: 새 문서' })).toBeVisible();
  await page.getByRole('button', { name: '이전' }).click();
  await expect.element(page.getByRole('dialog', { name: '처음 안내: 파일' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('status')).toHaveTextContent('아직 안 봄 · 그만둠');
});
