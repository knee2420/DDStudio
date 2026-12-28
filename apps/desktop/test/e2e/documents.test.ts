import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({
    '회의록.md': '---\n상태: 초안\n---\n\n# 회의록\n\n첫 문단입니다. [wikilink target="계획"]을 보세요.\n\n- 하나\n- 둘\n',
    '자료/계획.md': '# 계획\n\n고객에게 알린다.\n',
    '메모.txt': '글자 그대로\n',
    '일.outline': JSON.stringify({ version: 1, title: '일', rootNodes: [] }),
  });
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: `out/e2e/failed-${task.name.slice(0, 12)}.png` }))));

const disk = (path: string) => readFileSync(join(app.vault, path), 'utf8');
const row = (name: string) => app.page.getByRole('treeitem', { name });
const tab = (name: string) => app.page.locator('.dv-tab', { hasText: name });
const editor = () => app.page.locator('.app-document:visible .bn-editor').first();

it('파일 목록에서 문서를 연다', async () => {
  await row('회의록.md').click();
  await editor().getByText('첫 문단입니다').waitFor();
  expect(await tab('회의록').count()).toBe(1);
});

it('고치면 저절로 저장되고, 고치지 않은 곳은 그대로다', async () => {
  const before = disk('회의록.md');
  await editor().getByText('첫 문단입니다').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 더한 글');
  await until(() => expect(disk('회의록.md')).toContain('더한 글'));
  expect(disk('회의록.md').replace(' 더한 글', '')).toBe(before);
});

it('바깥에서 고친 글이 화면에 들어온다', async () => {
  writeFileSync(join(app.vault, '회의록.md'), disk('회의록.md').replace('- 둘', '- 둘\n- 셋'));
  await editor().getByText('셋', { exact: true }).waitFor();
});

it('문서 링크를 누르면 그 문서가 열린다', async () => {
  await editor().getByText('계획', { exact: true }).click();
  await editor().getByText('고객에게 알린다').waitFor();
});

it('이름으로 찾아 연다', async () => {
  await app.page.keyboard.press('Control+p');
  await app.page.keyboard.type('메모');
  await app.page.getByRole('option', { name: /메모/ }).first().click();
  await app.page.locator('textarea:visible').waitFor();
  expect(await app.page.locator('textarea:visible').inputValue()).toBe('글자 그대로\n');
});

it('폴더 전체에서 찾은 줄로 간다', async () => {
  await app.page.keyboard.press('Control+Shift+f');
  await app.page.getByRole('searchbox').or(app.page.locator('.app-shell input')).first().fill('알린다');
  await app.page.getByRole('treeitem', { name: /고객에게/ }).click();
  await editor().getByText('고객에게 알린다').waitFor();
});

it('이름을 바꾸면 열린 탭도 따라온다', async () => {
  await app.page.getByRole('button', { name: '파일', exact: true }).click();
  await row('회의록.md').click();
  await row('회의록.md').press('F2');
  await app.page.locator('.app-explorer input').fill('주간 회의.md');
  await app.page.keyboard.press('Enter');
  await until(() => expect(existsSync(join(app.vault, '주간 회의.md'))).toBe(true));
  await tab('주간 회의').waitFor();
  await editor().getByText('첫 문단입니다').waitFor();
});

it('껐다 켜도 열어 둔 탭이 그대로다', async () => {
  const titles = async () => (await app.page.locator('.dv-tab').allInnerTexts()).map((text) => text.trim());
  const before = await titles();
  await app.restart();
  await tab('주간 회의').waitFor();
  expect(await titles()).toEqual(before);
  await editor().getByText('첫 문단입니다').waitFor();
});

it('화면에서 난 오류가 없다', async () => {
  await app.page.screenshot({ path: 'out/e2e/documents.png' });
  expect(app.errors).toEqual([]);
});
