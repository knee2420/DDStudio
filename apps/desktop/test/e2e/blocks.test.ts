import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 블록 손잡이와 / 메뉴. 손잡이 안의 AI와 인용은 등급을 따른다
let app: RunningApp;
const DOC = '# 글\n\n첫째 문단\n\n둘째 문단\n\n1. 하나\n2. 둘\n3. 셋\n\n- 부모\n  - 자식\n- 이웃\n\n끝 문단\n';
beforeAll(async () => {
  app = await launchApp({ '글.md': DOC }, { plan: null });
  await signIn('무료');
  await openText();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-blocks.png' });
  console.error(app.errors.join('\n').slice(0, 3000), saved());
});
const saved = () => readFileSync(join(app.vault, '글.md'), 'utf8');
const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const text = (name: string) => editor().getByText(name, { exact: true }).first();
const handle = () => app.page.getByRole('button', { name: '블록 메뉴 열기' });
const openText = async () => {
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await editor().waitFor();
};
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const menuOf = async (name: string) => {
  await text(name).hover();
  await handle().click();
  await app.page.getByRole('menuitem', { name: '삭제', exact: true }).waitFor();
};
const item = (name: string | RegExp) => app.page.getByRole('menuitem', { name, exact: true });

it('무료: 손잡이 메뉴의 AI와 인용은 잠겨 있고, 누르면 어느 요금제부터인지 알린다', async () => {
  for (const name of ['AI 편집', '댓글', '인용 찾기']) {
    await menuOf('첫째 문단');
    await item(`${name} · 요금제에 없음`).click();
    await app.page.locator('.app-upgrade').getByText('「베이직」부터').waitFor();
    await app.page.locator('.app-upgrade').getByRole('button', { name: '닫기', exact: true }).click();
    await app.page.locator('.app-upgrade').waitFor({ state: 'detached' });
  }
  expect(saved()).toBe(DOC);
});

it('종류를 바꾸고, 복제하고, 지운다', async () => {
  await menuOf('첫째 문단');
  await item('다른 블록으로').click();
  await app.page.screenshot({ path: 'out/e2e/blocks-menu.png' });
  await item('제목2').click();
  await until(() => expect(saved()).toContain('## 첫째 문단\n'));
  await menuOf('둘째 문단');
  await item('복제').click();
  await until(() => expect(saved().match(/둘째 문단/g)).toHaveLength(2));
  await menuOf('둘째 문단');
  await item('삭제').click();
  await until(() => expect(saved().match(/둘째 문단/g)).toHaveLength(1));
});

it('번호 목록은 지우거나 옮기면 번호를 다시 매긴다', async () => {
  await menuOf('둘');
  await item('삭제').click();
  await until(() => expect(saved()).toContain('1. 하나\n2. 셋\n'));
});

it('손잡이를 끌면 딸린 항목까지 옮겨지고, 놓일 자리에 선이 보인다', async () => {
  await text('부모').hover();
  const from = (await handle().boundingBox())!;
  const to = (await text('끝 문단').boundingBox())!;
  await app.page.mouse.move(from.x + 6, from.y + 8);
  await app.page.mouse.down();
  await app.page.mouse.move(from.x + 14, from.y + 14, { steps: 4 });
  await app.page.mouse.move(to.x + 60, to.y + to.height - 2, { steps: 10 });
  await app.page.waitForTimeout(100);
  expect(await app.page.locator('.prosemirror-dropcursor-block, .bn-drop-cursor, .prosemirror-dropcursor-inline').count()).toBeGreaterThan(0);
  await app.page.mouse.up();
  await until(() => expect(saved()).toMatch(/- 이웃\n\n끝 문단\n\n- 부모\n {2}- 자식\n$/));
});

it('끌다가 Esc를 누르거나 제자리에 놓으면 그대로다', async () => {
  const before = saved();
  for (const how of ['Escape', 'self']) {
    await text('하나').hover();
    const from = (await handle().boundingBox())!;
    await app.page.mouse.move(from.x + 6, from.y + 8);
    await app.page.mouse.down();
    await app.page.mouse.move(from.x + 20, from.y + 60, { steps: 6 });
    if (how === 'Escape') await app.page.keyboard.press('Escape');
    else await app.page.mouse.move(from.x + 30, from.y + 8, { steps: 6 });
    await app.page.mouse.up();
    await app.page.waitForTimeout(300);
    expect(saved(), how).toBe(before);
  }
});

it('손잡이에서 형광펜을 칠하면 목록의 기호는 두고 글만 칠한다', async () => {
  await menuOf('이웃');
  await item('형광펜').click();
  await until(() => expect(saved()).toContain('- ==이웃=='));
});

it('+를 누르면 아래에 새 줄이 생기고 / 메뉴가 열린다. 글자로 걸러 넣는다', async () => {
  await text('끝 문단').hover();
  await app.page.getByRole('button', { name: '블록 추가' }).click();
  await app.page.getByRole('option', { name: /^콜아웃/ }).waitFor();
  await app.page.keyboard.type('구분');
  await app.page.getByRole('option', { name: /^구분선/ }).click();
  await until(() => expect(saved()).toContain('끝 문단\n\n---\n'));
});

it('베이직: 손잡이에서 그 블록의 글로 댓글을 단다', async () => {
  await signIn('베이직');
  await openText();
  await menuOf('둘째 문단');
  await item('댓글').click();
  const popup = app.page.getByRole('dialog', { name: '새 댓글', exact: true });
  await popup.getByRole('textbox').fill('이 문단 좋다');
  await app.page.keyboard.press('Enter');
  await app.page.locator('.app-comment-pin').first().waitFor();
  expect(app.errors).toEqual([]);
});
