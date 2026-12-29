import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('항목을 채우면 만들 파일이 보인다', async () => {
  close = openBook(App, 'playground');
  await page.getByLabelText('틀', { exact: true }).selectOptions('게임 기획서 (GDD)');
  await expect.element(page.getByText(/채울 것: 게임 이름/)).toBeVisible();
  await page.getByLabelText('게임 이름').fill('모래성');
  await page.getByLabelText('한 문장 소개').fill('파도가 오기 전에 쌓는다');
  await page.getByLabelText('장르').fill('퍼즐');
  await expect.element(page.getByText('모래성 기획서.md')).toBeVisible();
});
