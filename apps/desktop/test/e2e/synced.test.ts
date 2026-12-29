import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 한 글을 두 문서에서 함께 본다. 도구는 색인에게 물어 어디에 이어졌는지 안다
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '가.md': '# 가\n\n앞 글\n\n:::syncedSource {#a}\n\n함께 볼 글\n\n:::\n\n끝 글\n', '나.md': '# 나\n\n나의 글\n\n:::syncedBlock {target="가.md" block="a"} :::\n\n나의 끝\n' });
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-synced.png' });
  console.error(app.errors.join('\n').slice(0, 2000));
});
const disk = (name: string) => readFileSync(join(app.vault, name), 'utf8');
const box = () => app.page.locator('.dd-synced:visible').first();
const open = async (name: string) => {
  await app.page.getByRole('treeitem', { name: new RegExp(`^${name}`) }).click();
  await box().getByText('함께 볼 글').waitFor();
};
const caret = () => box().getByText('함께 볼 글').evaluate((element) => (globalThis as unknown as { getComputedStyle(element: unknown): { caretColor: string } }).getComputedStyle(element).caretColor);

it('넣은 쪽: 통째로 고른 뒤 안을 눌러도 커서가 보이고, 고치면 원본에 저장된다', async () => {
  await open('나');
  await app.page.screenshot({ path: 'out/e2e/synced-rest.png' });
  // 앞 줄에서 아래로 내려가면 상자가 통째로 골라진다
  await app.page.getByText('나의 글', { exact: true }).click();
  await app.page.keyboard.press('ArrowDown');
  await app.page.locator('.ProseMirror-hideselection').first().waitFor();
  await box().getByText('함께 볼 글').click();
  expect(await caret()).not.toBe('rgba(0, 0, 0, 0)');
  await app.page.keyboard.press('End');
  await app.page.keyboard.type('을 고침');
  await app.page.screenshot({ path: 'out/e2e/synced-copy.png' });
  await until(() => expect(disk('가.md')).toContain('함께 볼 글을 고침\n\n:::'));
});

it('넣은 쪽의 도구에서 원본 문서를 연다', async () => {
  await box().hover();
  await box().getByRole('button', { name: '원본: 가' }).click();
  await app.page.getByRole('menuitem', { name: /나.*이 문서/s }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/synced-menu.png' });
  await app.page.getByRole('menuitem', { name: /^가/ }).click();
  await app.page.locator('.dd-synced-source:visible').waitFor();
});

it('원본의 도구: 이어진 문서의 수를 보이고, 풀면 글만 남는다', async () => {
  await app.page.locator('.dd-synced-source:visible').getByText('함께 볼 글을 고침').click();
  await box().getByRole('button', { name: '1개 문서에 동기화' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/synced-source.png' });
  await box().getByRole('button', { name: '더 보기' }).click();
  await app.page.getByRole('menuitem', { name: '동기화 풀기' }).click();
  await until(() => expect(disk('가.md')).toBe('# 가\n\n앞 글\n\n함께 볼 글을 고침\n\n끝 글\n'));
});
