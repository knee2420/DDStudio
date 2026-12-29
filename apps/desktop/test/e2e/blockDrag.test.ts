import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import type { Locator } from 'playwright';
import { launchApp, until, type RunningApp } from './app';

// 마크다운 문서에서 끌어 놓기. 진짜 마우스로 끌고, 저장된 파일로 확인한다
let app: RunningApp;
const FOUR = '가 문단\n\n나 문단\n\n다 문단\n\n라 문단\n';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const names = ['곧장', '마퀴', '그림', '링크', '몸통', '단', '채팅', '왼쪽', '같은'];
beforeAll(async () => {
  app = await launchApp({
    ...Object.fromEntries(names.map((name) => [`${name}.md`, FOUR])),
    '몸통.md': '가 문단\n\n![[점.png|200]]\n\n나 문단\n\n다 문단\n',
    '오른쪽.md': '하나 문단\n\n둘 문단\n',
    '점.png': PIXEL,
    '참고.md': '참고\n',
    '긴글.md': `${FOUR}\n${Array.from({ length: 80 }, (_, index) => `줄 ${index}\n`).join('\n')}`,
  });
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-blockDrag.png' });
  await app.page.mouse.up();
});
const saved = (name: string) => readFileSync(join(app.vault, `${name}.md`), 'utf8');
const file = (name: string) => app.page.locator('.app-explorer').getByRole('treeitem', { name: new RegExp(`^${name}\\.`) }).first();
const editor = (at = 0) => app.page.locator('.app-block-editor .bn-editor:visible').nth(at);
const text = (name: string, at = 0) => editor(at).getByText(name, { exact: true }).first();
const line = () => app.page.locator('.dd-drop-line');
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;
const open = async (name: string) => {
  await file(name).click();
  await until(async () => expect(await app.page.locator('.dv-active-group .dv-active-tab .dd-ws-tab-title').first().innerText()).toBe(`${name}.md`));
  await text('나 문단').waitFor();
};
const press = async (x: number, y: number) => {
  await app.page.mouse.move(x, y);
  await app.page.mouse.down();
  await app.page.mouse.move(x + 8, y + 6, { steps: 4 });
};
const grab = async (name: string, at = 0) => {
  await text(name, at).hover();
  const box = await boxOf(app.page.getByRole('button', { name: '블록 메뉴 열기' }).first());
  await press(box.x + 8, box.y + 8);
  return box.x + 8;
};
const grabFile = async (name: string) => {
  const box = await boxOf(file(name));
  await press(box.x + 40, box.y + box.height / 2);
};
const moveTo = async (x: number, y: number) => {
  await app.page.mouse.move(x, y, { steps: 10 });
  await app.page.mouse.move(x + 1, y);
};
const drop = () => app.page.mouse.up();

it('손잡이를 잡고 곧장 내리면 그 줄의 아래로 간다', async () => {
  await open('곧장');
  const x = await grab('가 문단');
  const to = await boxOf(text('나 문단'));
  await moveTo(x, to.y + to.height - 3);
  await line().waitFor();
  await app.page.screenshot({ path: 'out/e2e/drag-line.png' });
  await drop();
  await until(() => expect(saved('곧장')).toBe('나 문단\n\n가 문단\n\n다 문단\n\n라 문단\n'));
  await line().waitFor({ state: 'detached' });
});

it('여백에서 끌어 고른 블록은 함께 옮긴다', async () => {
  await open('마퀴');
  const [first, second] = [await boxOf(text('가 문단')), await boxOf(text('나 문단'))];
  await app.page.mouse.move(first.x - 90, first.y - 6);
  await app.page.mouse.down();
  await app.page.mouse.move(second.x + 120, second.y + 18, { steps: 8 });
  await drop();
  await grab('나 문단');
  const to = await boxOf(text('라 문단'));
  await moveTo(to.x + 10, to.y + to.height - 3);
  await app.page.screenshot({ path: 'out/e2e/drag-many.png' });
  await drop();
  await until(() => expect(saved('마퀴')).toBe('다 문단\n\n라 문단\n\n가 문단\n\n나 문단\n'));
  expect(await app.page.locator('.bn-block-outer[data-block-selected="true"]').count()).toBe(2);
});

it('오른쪽 끝에 놓으면 단이 된다', async () => {
  await open('단');
  await grab('가 문단');
  const [to, page] = [await boxOf(text('다 문단')), await boxOf(editor().locator('.bn-block-outer').first())];
  await moveTo(page.x + page.width - 12, to.y + to.height / 2);
  await app.page.screenshot({ path: 'out/e2e/drag-column.png' });
  await drop();
  await until(() => expect(saved('단')).toBe('나 문단\n\n:::columns\n\n:::column\n\n다 문단\n\n:::\n\n:::column\n\n가 문단\n\n:::\n\n:::\n\n라 문단\n'));
});

it('파일 목록의 그림은 블록 사이에, 글 아래 빈 곳이면 맨 끝에 들어간다', async () => {
  await open('그림');
  for (const [name, below] of [['나 문단', 0], ['라 문단', 160]] as const) {
    await grabFile('점');
    const to = await boxOf(text(name));
    await moveTo(to.x + 20, to.y + to.height - 3 + below);
    await line().waitFor();
    await drop();
    await until(() => expect(saved('그림').match(/점\.png/g)).toHaveLength(below === 0 ? 1 : 2));
  }
  expect(saved('그림')).toMatch(/^가 문단\n\n나 문단\n\n!\[점\]\(점\.png\)\n\n다 문단\n\n라 문단\n\n!\[점\]\(점\.png\)\n$/);
});

it('파일 목록의 문서는 글자 사이에 링크로 들어가고, 그 자리가 보인다', async () => {
  await open('링크');
  await grabFile('참고');
  const to = await boxOf(text('나 문단'));
  await moveTo(to.x + to.width + 100, to.y + to.height / 2);
  await line().waitFor();
  expect(await line().getAttribute('data-kind')).toBe('inline');
  await drop();
  await until(() => expect(saved('링크')).toBe('가 문단\n\n나 문단[[참고]]\n\n다 문단\n\n라 문단\n'));
});

it('이미지는 몸통을 잡아 끌어도 옮겨진다', async () => {
  await open('몸통');
  await until(async () => expect((await boxOf(editor().locator('img').first())).height).toBeGreaterThan(100));
  const image = await boxOf(editor().locator('img').first());
  await press(image.x + image.width / 2, image.y + image.height / 2);
  const to = await boxOf(text('다 문단'));
  await moveTo(to.x + 10, to.y + to.height - 3);
  await drop();
  await until(() => expect(saved('몸통')).toBe('가 문단\n\n나 문단\n\n다 문단\n\n![[점.png|200]]\n'));
});

it('옆 문서로 옮기고, 되돌리면 원래 문서로 돌아온다', async () => {
  await open('왼쪽');
  await grabFile('오른쪽');
  const group = await boxOf(app.page.locator('.dv-groupview:visible').first());
  await moveTo(group.x + group.width - 12, group.y + group.height / 2);
  await app.page.waitForTimeout(400);
  await app.page.mouse.move(group.x + group.width - 11, group.y + group.height / 2);
  await app.page.waitForTimeout(100);
  await drop();
  await text('하나 문단', 1).waitFor();
  await grab('나 문단');
  const to = await boxOf(text('하나 문단', 1));
  await moveTo(to.x + 5, to.y + to.height - 3);
  await drop();
  await until(() => expect([saved('왼쪽'), saved('오른쪽')]).toEqual(['가 문단\n\n다 문단\n\n라 문단\n', '하나 문단\n\n나 문단\n\n둘 문단\n']));
  await app.page.keyboard.press('Control+z');
  await until(() => expect([saved('왼쪽'), saved('오른쪽')]).toEqual([FOUR, '하나 문단\n\n둘 문단\n']));
});

it('같은 문서를 두 칸에 열고 옮겨도 겹치거나 사라지지 않는다', async () => {
  await app.page.locator('.dd-ws-tab').filter({ hasText: '왼쪽.md' }).first().click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: '아래로 분할', exact: true }).click();
  await until(async () => expect(await app.page.locator('.app-block-editor .bn-editor:visible').filter({ hasText: '가 문단' }).count()).toBe(2));
  await until(async () => expect(await editor(1).innerText()).toContain('가 문단'));
  await grab('가 문단');
  const to = await boxOf(text('다 문단', 1));
  await moveTo(to.x + 5, to.y + to.height - 3);
  await drop();
  await until(() => expect(saved('왼쪽')).toBe('나 문단\n\n다 문단\n\n가 문단\n\n라 문단\n'));
  await app.page.screenshot({ path: 'out/e2e/drag-same.png' });
  for (const at of [0, 1]) await until(async () => expect((await editor(at).innerText()).match(/. 문단/g)).toEqual(['나 문단', '다 문단', '가 문단', '라 문단']));
});

it('블록을 채팅 입력칸에 놓으면 출처가 달린 조각이 되고, 문서는 그대로다', async () => {
  await open('채팅');
  await app.page.getByRole('button', { name: /AI 채팅/ }).first().click();
  const input = app.page.locator('textarea.agent-input:visible').first();
  await input.waitFor();
  const at = await app.page.locator('.app-block-editor .bn-editor:visible').evaluateAll((all, name) => all.findIndex((each) => each.textContent!.includes('가 문단') && each.closest('.app-document') === document.querySelector(name)), '.dv-active-group .app-document');
  await grab('나 문단', Math.max(at, 0));
  const to = await boxOf(input);
  await moveTo(to.x + 30, to.y + 10);
  await drop();
  const chips = app.page.locator('.agent-composer').getByRole('list', { name: '붙인 것' });
  await chips.getByText('나 문단', { exact: true }).waitFor();
  await chips.getByText('블록 1개 · 채팅.md').waitFor();
  expect(await input.inputValue()).toBe('');
  expect(saved('채팅')).toBe(FOUR);
});

it('긴 문서의 아래 끝까지 끌면 저절로 내려간다', async () => {
  await open('긴글');
  await app.page.evaluate(() => window.addEventListener('scroll', ({ target }) => { document.body.dataset['scrolled'] = String((target as Element).scrollTop); }, true));
  await grab('나 문단');
  const box = await boxOf(app.page.locator('.dv-active-group').first());
  for (let step = 0; step < 40; step++) {
    await app.page.mouse.move(box.x + box.width / 2 + (step % 2), box.y + box.height - 12);
    await app.page.waitForTimeout(40);
  }
  expect(Number(await app.page.evaluate(() => document.body.dataset['scrolled']))).toBeGreaterThan(50);
  await app.page.keyboard.press('Escape');
  await drop();
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
