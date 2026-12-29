import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// AI의 답을 문단·절·항목마다 문서, 아웃라인, 메모, 서재로 보내기
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 글\n\n고객은 늘었다.\n', '뼈대.outline': '' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await editor().waitFor();
  await app.page.getByRole('button', { name: 'AI 채팅' }).last().click();
  await chat().locator('textarea.agent-input').fill(['## 시장', '시장은 넓다.', '### 속', '깊다.', '## 끝', '마친다.'].join('\n'));
  await chat().locator('textarea.agent-input').press('Enter');
  await reply().getByText('마친다.').waitFor();
  await reply().getByRole('button', { name: '답 보내기' }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-send.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});
const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const chat = () => app.page.locator('.app-chat');
const reply = () => chat().locator('.agent-message[data-role="assistant"]').last();
const menu = () => app.page.locator('.app-send-menu');
const openMenu = async (text: string, name: string) => {
  await reply().getByText(text, { exact: true }).hover();
  await reply().getByRole('button', { name }).click();
  await menu().waitFor();
};
const pick = async (name: RegExp) => {
  await menu().getByRole('menuitem', { name }).click();
  await menu().waitFor({ state: 'detached' });
};
const saved = (uri = '글.md') => readFileSync(join(app.vault, uri), 'utf8');

it('문단을 커서 자리에 회색으로 띄우고 Tab으로 받는다', async () => {
  await editor().getByText('고객은 늘었다.').click();
  await app.page.keyboard.press('End');
  await openMenu('시장은 넓다.', '이 문단 보내기');
  await app.page.screenshot({ path: 'out/e2e/send-menu.png' });
  await pick(/글\.md.*커서에/);
  await until(async () => expect(await app.page.locator('.dd-inline-suggestion').innerText()).toContain('시장은 넓다.'));
  expect(saved()).not.toContain('시장은 넓다.');
  await app.page.keyboard.press('Tab');
  await until(() => expect(saved()).toContain('고객은 늘었다. 시장은 넓다.'));
});

it('제목에서 보내면 그 절이 통째로 문서 끝에 들어간다', async () => {
  await openMenu('시장', '이 절 보내기');
  await pick(/글\.md.*끝에/);
  await until(() => expect(saved()).toMatch(/넓다\.\n\n## 시장\n\n시장은 넓다\.\n\n### 속\n\n깊다\.\n$/));
});

it('메모와 서재에 남기고, 대화에 다시 붙인다', async () => {
  await openMenu('깊다.', '이 문단 보내기');
  await pick(/메모로 저장/);
  await openMenu('시장', '이 절 보내기');
  await pick(/서재에 저장/);
  await app.page.getByRole('button', { name: '글 옆의 칸' }).click();
  const side = app.page.getByRole('complementary', { name: '글 옆의 칸' });
  await side.getByRole('tab', { name: '노트' }).click();
  await side.locator('.sn-panel').getByRole('button', { name: /깊다\./ }).waitFor();
  await side.getByRole('tab', { name: '서재' }).click();
  await side.getByText(/^시장/).first().waitFor();
  await app.page.getByRole('button', { name: '서재: 서재 1개' }).waitFor();
  await openMenu('마친다.', '이 문단 보내기');
  await pick(/대화에 다시 붙이기/);
  await chat().locator('form, .agent-composer').getByText('마친다.').first().waitFor();
});

it('Shift와 누르면 고르지 않고 지금 문서로, 아웃라인을 열면 불릿으로', async () => {
  await app.page.getByRole('treeitem', { name: /^뼈대/ }).click();
  await app.page.locator('.app-tab-outline, .outline-editor, [data-outline]').first().waitFor({ timeout: 3000 }).catch(() => undefined);
  await openMenu('시장', '이 절 보내기');
  await pick(/뼈대\.outline.*불릿/);
  await until(() => expect(saved('뼈대.outline')).toContain('깊다.'));
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await editor().getByText('고객은 늘었다.').click();
  await app.page.keyboard.press('Home');
  await reply().getByText('마친다.', { exact: true }).hover();
  await reply().getByRole('button', { name: '이 문단 보내기' }).click({ modifiers: ['Shift'] });
  await until(async () => expect(await app.page.locator('.dd-inline-suggestion').innerText()).toContain('마친다.'));
  expect(app.errors).toEqual([]);
});

it('무료로 내려가면 받아 둔 제안은 넣을 수 있지만, 새로 다듬지는 못한다', async () => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: '무료 계정' }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe('무료'));
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.getByRole('button', { name: '제안 다듬기' }).click();
  await app.page.locator('.app-upgrade').getByText('「베이직」부터').waitFor();
  await app.page.locator('.app-upgrade').getByRole('button', { name: '닫기', exact: true }).click();
  await app.page.getByRole('button', { name: /수락/ }).click();
  await until(() => expect(saved()).toContain('마친다.고객은 늘었다.'));
});
