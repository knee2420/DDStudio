/// <reference lib="dom" />
import type { Locator } from 'playwright';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 탭과 나눈 화면. 바탕 기능이라 무료 등급으로 본다
let app: RunningApp;
const NAMES = Array.from({ length: 5 }, (_, n) => `문서${n + 1}`);
beforeAll(async () => {
  app = await launchApp(Object.fromEntries(NAMES.map((name) => [`${name}.md`, `# ${name}\n\n본문이다.\n`])), { plan: 'free' });
  await file('문서1').waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-tabs.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});

const file = (name: string) => app.page.locator('.app-explorer').getByRole('treeitem', { name: new RegExp(`^${name}\\.md`) }).first();
const tabs = (inside: Locator = app.page.locator('body')) => inside.locator('.dd-ws-tab-title').allInnerTexts();
const tab = (name: string) => app.page.locator('.dd-ws-tab').filter({ hasText: `${name}.md` }).first();
const groups = () => app.page.locator('.dv-groupview:visible');
const active = () => app.page.locator('.dv-active-group .dv-active-tab .dd-ws-tab-title').first().innerText();
const open = async (...names: string[]) => {
  for (const name of names) {
    await file(name).click();
    await until(async () => expect(await active()).toBe(`${name}.md`));
  }
};
const tabMenu = async (name: string, item: string) => {
  await tab(name).click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: item, exact: true }).click();
};
const drag = async (from: Locator, to: { x: number; y: number }) => {
  const box = (await from.boundingBox())!;
  await app.page.mouse.move(box.x + 20, box.y + box.height / 2);
  await app.page.mouse.down();
  await app.page.mouse.move(box.x + 40, box.y + box.height / 2 + 4, { steps: 4 });
  await app.page.mouse.move(to.x - 6, to.y - 2, { steps: 8 });
  await app.page.mouse.move(to.x, to.y, { steps: 4 });
  // 자리가 벌어지는 움직임이 끝난 뒤에 놓는다
  await app.page.waitForTimeout(350);
  await app.page.mouse.move(to.x + 1, to.y, { steps: 2 });
  await app.page.waitForTimeout(100);
  const shown = await app.page.locator('.dv-drop-target-selection, .dv-drop-target-dropzone, .dv-drop-target-anchor').count();
  await app.page.mouse.up();
  return shown;
};
const boxOf = async (at: number) => (await groups().nth(at).boundingBox())!;

it('탭이 없으면 할 일을 단추로 보이고, 누르면 된다', async () => {
  const empty = app.page.getByRole('group', { name: '열린 탭이 없습니다' });
  for (const name of [/^새 문서/, /문서 이름으로 열기/, /명령 찾기/]) await empty.getByRole('button', { name }).waitFor();
  await empty.getByRole('button', { name: /문서 이름으로 열기/ }).click();
  await app.page.getByRole('option', { name: /문서1/ }).first().click();
  await until(async () => expect(await tabs()).toEqual(['문서1.md']));
});

it('단축키로 옆 탭과 몇 번째 탭으로 간다', async () => {
  await open('문서2', '문서3', '문서4');
  await app.page.keyboard.press('Control+Tab');
  await until(async () => expect(await active()).toBe('문서1.md'));
  await app.page.keyboard.press('Control+Shift+Tab');
  await until(async () => expect(await active()).toBe('문서4.md'));
  await app.page.keyboard.press('Control+2');
  await until(async () => expect(await active()).toBe('문서2.md'));
  await app.page.keyboard.press('Control+9');
  await until(async () => expect(await active()).toBe('문서4.md'));
});

it('탭을 끌어 차례를 바꾼다', async () => {
  const first = (await tab('문서1').boundingBox())!;
  await drag(tab('문서4'), { x: first.x + 4, y: first.y + first.height / 2 });
  await until(async () => expect((await tabs())[0]).toBe('문서4.md'));
  const last = (await tab('문서3').boundingBox())!;
  await drag(tab('문서4'), { x: last.x + last.width - 4, y: last.y + last.height / 2 });
  await until(async () => expect(await tabs()).toEqual(['문서1.md', '문서2.md', '문서3.md', '문서4.md']));
});

it('메뉴로 오른쪽, 다른 것, 모두를 닫는다. 고정한 탭은 남는다', async () => {
  await tabMenu('문서1', '탭 고정');
  await tabMenu('문서3', '오른쪽 탭 닫기');
  await until(async () => expect(await tabs()).toEqual(['문서1.md', '문서2.md', '문서3.md']));
  await tabMenu('문서3', '다른 탭 모두 닫기');
  await until(async () => expect(await tabs()).toEqual(['문서1.md', '문서3.md']));
  await tabMenu('문서3', '모두 닫기');
  await until(async () => expect(await tabs()).toEqual(['문서1.md']));
});

it('파일을 칸 가장자리에 놓으면 나눠서, 탭 줄에 놓으면 그 칸의 탭으로 연다', async () => {
  const box = await boxOf(0);
  expect(await drag(file('문서2'), { x: box.x + box.width - 12, y: box.y + box.height / 2 })).toBeGreaterThan(0);
  await until(async () => expect(await groups().count()).toBe(2));
  expect(await tabs(groups().nth(1))).toEqual(['문서2.md']);
  const line = (await groups().nth(1).locator('.dv-void-container').first().boundingBox())!;
  await drag(file('문서3'), { x: line.x + line.width / 2, y: line.y + line.height / 2 });
  await until(async () => expect(await tabs(groups().nth(1))).toEqual(['문서2.md', '문서3.md']));
});

it('나눈 칸의 글은 한쪽을 고치면 다른 쪽도 바로 바뀐다', async () => {
  await tab('문서3').click();
  await tabMenu('문서3', '아래로 분할');
  await until(async () => expect(await groups().count()).toBe(3));
  const editors = app.page.locator('.app-block-editor [contenteditable="true"]:visible').filter({ hasText: '문서3' });
  await until(async () => expect(await editors.count()).toBe(2));
  await editors.first().getByText('본문이다.').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 함께 고친다');
  await until(async () => expect(await editors.nth(1).innerText()).toContain('함께 고친다'));
});

it('지금 쓰는 칸이 또렷하고, 경계선을 끌고, 두 번 누르면 같은 크기가 된다', async () => {
  const dim = await app.page.locator('.dv-inactive-group > .dv-tabs-and-actions-container').first().evaluate((element) => Number(getComputedStyle(element).opacity));
  expect(dim).toBeLessThan(1);
  const sash = app.page.locator('.dv-horizontal > .dv-sash-container > .dv-sash').first();
  const place = async () => {
    const at = (await sash.boundingBox())!;
    return { x: at.x + at.width / 2, y: at.y + at.height / 4 };
  };
  const from = await place();
  await app.page.mouse.move(from.x, from.y);
  await app.page.mouse.down();
  await app.page.mouse.move(from.x + 120, from.y, { steps: 5 });
  await app.page.mouse.up();
  const [left, right] = [await boxOf(0), await boxOf(1)];
  expect(left.width - right.width).toBeGreaterThan(100);
  const to = await place();
  await app.page.mouse.dblclick(to.x, to.y);
  await until(async () => expect(Math.abs((await boxOf(0)).width - (await boxOf(1)).width)).toBeLessThan(8));
});

it('탭을 다른 칸으로 옮기면 빈 칸은 저절로 없어진다', async () => {
  const last = groups().nth(2);
  const from = last.locator('.dd-ws-tab').first();
  const line = (await groups().nth(0).locator('.dv-void-container').first().boundingBox())!;
  await drag(from, { x: line.x + line.width / 2, y: line.y + line.height / 2 });
  await until(async () => expect(await groups().count()).toBe(2));
  expect(await tabs(groups().nth(0))).toContain('문서3.md (분할)');
});

it('탭을 가장자리에 놓으면 놓을 자리를 보이고 화면을 나눈다', async () => {
  const box = await boxOf(0);
  expect(await drag(groups().nth(0).locator('.dd-ws-tab').last(), { x: box.x + box.width / 2, y: box.y + box.height - 12 })).toBeGreaterThan(0);
  await until(async () => expect(await groups().count()).toBe(3));
});

it('탭이 넘치면 펼침 목록이나 가로 스크롤로 본다', async () => {
  await tabMenu('문서1', '고정 해제').catch(() => app.page.keyboard.press('Escape'));
  await app.page.setViewportSize({ width: 900, height: 700 }).catch(() => undefined);
  await groups().nth(0).locator('.dd-ws-tab').first().click();
  for (const name of NAMES) await app.page.evaluate((title) => title, name).then(() => file(name).click());
  await until(async () => expect(await app.page.locator('.dv-tabs-overflow-dropdown-root, .dv-tabs-overflow-dropdown-default, .dv-scrollbar-horizontal').count()).toBeGreaterThan(0));
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
