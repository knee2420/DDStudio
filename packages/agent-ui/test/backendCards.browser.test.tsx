import { openBook } from 'dev-book/testing';
import { expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { App } from '../dev/App';
import { describeQuota } from '../src/react';

const card = (name: string) => page.getByRole('region', { name });
it('하나만 고르고, 덜 채운 것은 고를 수 없다', async () => {
  onTestFinished(openBook(App, 'backend-cards'));
  await card('내 구독').getByRole('button').click();
  await expect.element(card('내 구독').getByRole('button', { name: '쓰는 중' })).toBeVisible();
  await expect.element(card('내 키').getByRole('button', { name: '이것으로 쓰기' })).toBeVisible();
  await expect.element(card('회사 서버').getByRole('button')).toBeDisabled();
});
it('모르는 남은 양은 모른다고 하고 막대를 그리지 않는다', async () => {
  onTestFinished(openBook(App, 'backend-cards'));
  await expect.element(card('내 키')).toMatchTextContent(/60% 남음.*3 \/ 60 번 남음.*남은 양을 알려 주지 않음/);
  expect(card('내 키').getByRole('meter').elements()).toHaveLength(2);
  expect(describeQuota({ id: 'x', label: '', usedPercent: 130, remaining: null, limit: null, unit: null, resetsAt: null })).toBe('0% 남음');
});
