import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';

let close: () => void;
afterEach(() => close());
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
const message = page.getByTestId('message');

it('받다가 실패해도 다시 받아 설치까지 간다', async () => {
  close = openBook(App, 'update-simulator');
  await click('받기 실패 후 재시도');
  await expect.element(page.getByRole('button', { name: '받기', exact: true })).toBeDisabled();
  await click('업데이트 확인');
  await click('받기');
  await expect.element(message).toMatchTextContent(/받지 못했습니다/);
  await click('받기');
  await expect.element(message).toMatchTextContent(/준비됨/);
  await click('다시 시작해 설치');
  await expect.element(page.getByText(/앱을 다시 시작해 설치/)).toBeVisible();
});

it('앱 ID가 비면 설정 대신 까닭을 보여 준다', async () => {
  close = openBook(App, 'builder-config');
  await expect.element(page.getByTestId('config')).toMatchTextContent(/com.example.ddstudio/);
  await page.getByLabelText('앱 ID').fill('');
  await expect.element(page.getByRole('alert')).toMatchTextContent(/앱 ID가 비었거나/);
});
