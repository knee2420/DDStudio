import { mkdirSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  app = await launchApp({ '글.md': '# 글\n' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-accountProfile.png' });
});
const page = () => app.page.locator('.app-account-page');
const field = (name: string) => page().getByRole('textbox', { name, exact: true });
const save = () => page().getByRole('button', { name: '저장', exact: true });
const open = async () => {
  if (!(await page().isVisible())) await app.page.locator('.app-account').click();
  await page().getByRole('form', { name: '계정 정보' }).waitFor();
};
const values = async () => [await field('이름').inputValue(), await field('이메일').inputValue()];

it('간직한 정보가 보이고, 잘못 적으면 저장하지 않는다', async () => {
  await open();
  expect(await values()).toEqual(['프리미엄 시험 계정', '']);
  await page().getByText('dev:premium', { exact: true }).waitFor();
  expect(await save().isDisabled()).toBe(true);
  await field('이름').fill('  ');
  await field('이메일').fill('메일아님');
  await save().click();
  await page().getByText('이름을 적어 주세요').waitFor();
  await page().getByText('이메일 주소의 모양이 아닙니다').waitFor();
  await app.page.screenshot({ path: 'out/e2e/accountProfile-wrong.png' });
  await page().getByRole('button', { name: '되돌리기' }).click();
  expect(await values()).toEqual(['프리미엄 시험 계정', '']);
  await page().getByText('이름을 적어 주세요').waitFor({ state: 'detached' });
});

it('에이전트가 일하는 중에 고쳐도 일이 이어지고, 다시 켜거나 다시 들어와도 남는다', async () => {
  await app.page.keyboard.press('Escape');
  const chat = app.page.locator('.app-chat');
  if (!(await chat.isVisible())) await app.page.getByRole('button', { name: 'AI 채팅' }).first().click();
  await chat.locator('textarea.agent-input').fill('일 하나\n!wait 4000\n끝까지 했습니다');
  await chat.locator('textarea.agent-input').press('Enter');
  await chat.locator('.agent-message[data-role="assistant"]').last().getByText('일 하나').waitFor();

  await open();
  await field('이름').fill('한가람');
  await field('이메일').fill('garam@example.test');
  await save().click();
  await until(async () => expect(await app.page.locator('.app-account').getAttribute('aria-label')).toBe('계정 한가람 · 프리미엄'));
  await until(async () => expect(await save().isDisabled()).toBe(true));
  await app.page.screenshot({ path: 'out/e2e/accountProfile-saved.png' });
  await app.page.keyboard.press('Escape');
  await chat.locator('.agent-message[data-role="assistant"]').last().getByText('끝까지 했습니다').waitFor();

  await app.restart();
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
  await open();
  expect(await values()).toEqual(['한가람', 'garam@example.test']);
  await page().getByRole('button', { name: '로그아웃' }).click();
  await page().getByRole('button', { name: '프로 계정' }).click();
  await until(async () => expect(await values()).toEqual(['프로 시험 계정', '']));
  await page().getByRole('button', { name: '로그아웃' }).click();
  await page().getByRole('button', { name: '프리미엄 계정' }).click();
  await until(async () => expect(await values()).toEqual(['한가람', 'garam@example.test']));
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
