import { openBook } from 'dev-book/testing';
import { afterEach, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { App } from '../dev/App';

let close = () => {};
afterEach(() => close());

it('치다 멈추면 제안이 보이고, 다듬고, 받으면 글에 들어간다', async () => {
  close = openBook(App, 'playground');
  const area = page.getByLabelText('글', { exact: true });
  await userEvent.click(area);
  await userEvent.keyboard('{End} 이번 달도');
  await expect.element(page.getByTestId('state')).toMatchTextContent('보이는 중');
  await page.getByRole('button', { name: '더 간결하게' }).click();
  await expect.element(page.getByTestId('ghost')).toMatchTextContent('다음 달부터 시험 판매.');
  await userEvent.click(area);
  await userEvent.keyboard('{Tab}');
  await expect.element(area).toHaveValue('봄 매출이 조금 늘었다. 이번 달도 다음 달부터 시험 판매.');
  await expect.element(page.getByTestId('state')).toMatchTextContent('쉬는 중');
});
