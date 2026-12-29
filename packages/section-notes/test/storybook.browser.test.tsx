import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());
const status = () => page.getByRole('status');

it('체크한 자료만으로 짓고, 완료하면 히스토리로 간다', async () => {
  close = openBook(App, 'panel');
  await expect.element(page.getByLabelText('고른 자료')).toHaveTextContent('4/4');
  await page.getByRole('checkbox', { name: '고객 인터뷰.md 참고 포함' }).click();
  await expect.element(page.getByLabelText('고른 자료')).toHaveTextContent('3/4');
  await page.getByRole('button', { name: '이 출처로 생성' }).click();
  await expect.element(status()).toHaveTextContent('생성: 요구사항.md, 참고 글, 시장 조사.pdf');
  await page.getByRole('button', { name: '완료 처리' }).click();
  await page.getByRole('button', { name: /완료된 메모 히스토리/ }).click();
  await page.getByRole('button', { name: '다시 열기' }).click();
  await expect.element(page.getByRole('button', { name: /완료된 메모 히스토리/ })).not.toBeInTheDocument();
});
it('지침에 @로 자료를 끼우고, Enter와 Tab으로 하위 불릿을 만든다', async () => {
  close = openBook(App, 'popup');
  await page.getByRole('textbox', { name: '지침 2' }).click();
  await userEvent.keyboard('{End}{Enter}@시장');
  await page.getByRole('option', { name: /시장 조사/ }).click();
  await expect.element(page.getByRole('textbox', { name: '지침 3' })).toMatchTextContent(/시장 조사.pdf/);
  await userEvent.keyboard('표만{Enter}{Tab}둘째');
  await expect.element(page.getByRole('textbox', { name: '지침 4' })).toMatchTextContent(/둘째/);
});
it('읽기만이면 지침과 새 메모가 막힌다', async () => {
  close = openBook(App, 'locked');
  await expect.element(page.getByRole('button', { name: '새 메모' })).toBeDisabled();
  await page.getByRole('button', { name: /지침 · 메모/ }).click();
  await expect.element(page.getByRole('textbox', { name: '지침 1' })).toHaveAttribute('contenteditable', 'false');
});
it('비어 있으면 더하는 법을 알리고, +로 더한다', async () => {
  close = openBook(App, 'empty');
  await expect.element(page.getByText(/아직 등록된 메모가 없습니다/)).toBeVisible();
  await page.getByRole('button', { name: '새 메모' }).click();
  await expect.element(page.getByText('L30 빈칸 메모')).toBeVisible();
});
