import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { askedWorks, callHost, launchApp, until, type RunningApp } from './app';

// 이어 쓰기 제안과 고른 글 고치기. 흉내 모델은 문서에 적힌 `!답 …`을 그대로 답한다
let app: RunningApp;
const TEXT = '# 글\n\n고객은 늘었다. 매출도 늘었다.\n\n!답 그래서 비용을 줄였다.\n\n!다듬은답 비용을 줄였다.\n\n시장은\n';
beforeAll(async () => {
  app = await launchApp({ '글.md': TEXT, '고침.md': '!답 {"text":"고객은 두 배로 늘었다.","changes":[{"what":"수를 밝힘","why":"더 또렷함"}]}\n\n고객은 늘었다.\n' }, { plan: null, args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-writing.png' }))));

const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const ghost = () => app.page.locator('.dd-inline-suggestion');
const bar = () => app.page.getByRole('group', { name: '이어 쓰기 제안' });
const picked = () => app.page.getByRole('toolbar', { name: '고른 글' });
const upgrade = () => app.page.locator('.app-upgrade');
const saved = (name = '글.md') => readFileSync(join(app.vault, name), 'utf8');
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const open = async (name: string) => {
  await app.page.getByRole('treeitem', { name: new RegExp(`^${name}`) }).click();
  await editor().waitFor();
};
const endOf = async (text: string) => {
  await editor().getByText(text).click();
  await app.page.keyboard.press('End');
};

it('무료: 단추는 자물쇠와 함께 보이고, 누르면 안내만 한다. 본체도 막는다', async () => {
  await signIn('무료');
  await open('글');
  await editor().getByText('고객은 늘었다').click({ clickCount: 3 });
  await picked().getByRole('button', { name: /AI 편집/ }).getByRole('img', { name: '요금제에 없음' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/writing-free.png' });
  await picked().getByRole('button', { name: /AI 편집/ }).click();
  await upgrade().getByText('「베이직」부터').waitFor();
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await upgrade().waitFor({ state: 'detached' });
  expect(await app.page.getByRole('dialog', { name: 'AI 편집' }).count()).toBe(0);
  await endOf('시장은');
  await app.page.keyboard.press('Alt+Shift+\\');
  await upgrade().getByText('「베이직」부터').waitFor();
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await expect(callHost(app.page, 'workbench.quickAsk.ask', { feature: 'ai.inline', instruction: '', prompt: '!답 네' })).rejects.toThrow(/베이직부터/);
});

it('베이직: Alt+Shift+\\로 회색 제안을 받아 다듬고, 수락하면 파일에 들어간다', async () => {
  await signIn('베이직');
  await open('글');
  await endOf('시장은');
  await app.page.keyboard.type(' ');
  await app.page.keyboard.press('Alt+Shift+\\');
  await until(async () => expect(await ghost().innerText()).toContain('그래서 비용을 줄였다.'));
  expect(saved()).not.toContain('시장은 그래서');
  await app.page.screenshot({ path: 'out/e2e/writing-suggestion.png' });
  await bar().getByRole('button', { name: '제안 다듬기' }).click();
  await bar().getByRole('button', { name: '더 간결하게' }).click();
  await until(async () => expect((await ghost().innerText()).trim()).toBe('비용을 줄였다.'));
  await bar().getByRole('button', { name: '수락' }).click();
  await until(() => expect(saved()).toContain('시장은 비용을 줄였다.'));
  await app.page.keyboard.press('Control+Z');
  await until(() => expect(saved()).not.toContain('시장은 비용'));
});

it('Esc와 싫어요는 버리고, Tab은 받는다', async () => {
  await endOf('시장은');
  for (const drop of [() => app.page.keyboard.press('Escape'), () => bar().getByRole('button', { name: '싫어요' }).click()]) {
    await app.page.keyboard.press('Alt+Shift+\\');
    await ghost().waitFor();
    await drop();
    await ghost().waitFor({ state: 'detached' });
    await bar().waitFor({ state: 'detached' });
  }
  await app.page.keyboard.press('Alt+Shift+\\');
  await ghost().waitFor();
  await app.page.keyboard.press('Tab');
  await until(() => expect(saved()).toContain('시장은 그래서 비용을 줄였다.'));
  await bar().waitFor({ state: 'detached' });
});

it('저절로 제안은 설정에서 켠 뒤에만, 쓰다 멈추면 나온다', async () => {
  await app.page.keyboard.type(' 또');
  await app.page.waitForTimeout(1200);
  expect(await ghost().count()).toBe(0);
  await app.page.locator('.app-profile').getByRole('button', { name: '설정' }).click();
  await app.page.locator('.app-settings nav').getByRole('button', { name: '문서와 링크' }).click();
  await app.page.getByRole('switch', { name: '멈추면 이어 쓸 글 제안' }).click();
  await open('글');
  await endOf('시장은');
  // 저절로 짓는 것은 시킨 일이 아니므로 「작업」에 오르지 않는다
  const before = await askedWorks(app.page, '이어 쓰기');
  expect(before.length).toBeGreaterThan(0);
  await app.page.keyboard.type(' 더');
  await until(async () => expect(await ghost().innerText()).toContain('그래서 비용을'));
  expect(await askedWorks(app.page, '이어 쓰기')).toEqual(before);
  await app.page.keyboard.press('Escape');
});

it('고른 글을 고치면 바로 들어가고, 무엇이 왜 바뀌었는지 보이며, 되돌렸다 다시 넣는다', async () => {
  await open('고침');
  await editor().getByText('고객은 늘었다.', { exact: true }).click({ clickCount: 3 });
  await picked().getByRole('button', { name: 'AI 편집' }).click();
  const edit = app.page.getByRole('dialog', { name: 'AI 편집' });
  await app.page.screenshot({ path: 'out/e2e/writing-edit-ask.png' });
  await edit.getByRole('textbox').fill('수를 넣어 줘');
  await edit.getByRole('button', { name: '실행', exact: true }).click();
  await edit.getByText('수를 밝힘').waitFor();
  await until(() => expect(saved('고침.md')).toContain('\n\n고객은 두 배로 늘었다.'));
  await app.page.screenshot({ path: 'out/e2e/writing-edit-done.png' });
  await edit.getByRole('button', { name: '실행 취소' }).click();
  await until(() => expect(saved('고침.md')).toMatch(/\n\n고객은 늘었다\.\s*$/));
  await edit.getByRole('button', { name: '다시 적용' }).click();
  await until(() => expect(saved('고침.md')).toMatch(/\n\n고객은 두 배로 늘었다\.\s*$/));
  await edit.getByRole('button', { name: '완료' }).click();
  await edit.waitFor({ state: 'detached' });
});

it('Ctrl+L은 고른 글을 대화에 붙인다', async () => {
  await editor().getByText('고객은 두 배로 늘었다.', { exact: true }).click({ clickCount: 3 });
  await app.page.keyboard.press('Control+L');
  await app.page.locator('.app-chat').getByText(/고객은 두 배로/).first().waitFor();
  expect(app.errors).toEqual([]);
});
