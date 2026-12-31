import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => void (app = await launchApp({ '글.md': '# 제목\n\n처음 글\n', '둘.md': '다른 문서\n' })));
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: `out/e2e/failed-${task.name.slice(0, 12)}.png` }))));

const disk = (path: string) => readFileSync(join(app.vault, path), 'utf8');
const editor = () => app.page.locator('.app-document:visible .bn-editor').first();
const toast = (text: string | RegExp) => app.page.getByText(text).first().waitFor();
const versions = () => app.page.getByRole('list', { name: '문서의 이력' }).locator('li');
const openFile = (name: string) => app.page.getByRole('tree', { name: '파일' }).getByRole('treeitem', { name, exact: true }).click();

it('Ctrl+S는 지금 문서만 버전으로 남긴다', async () => {
  await openFile('글.md');
  await editor().getByText('처음 글').click();
  await app.page.keyboard.press('Control+s');
  await toast('버전을 저장했습니다 · 버전 1');
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 그리고 둘째 글');
  await app.page.getByRole('button', { name: '이력 보기' }).first().click();
  await app.page.getByRole('textbox', { name: '버전의 이름' }).fill('둘째 글을 더함');
  await app.page.keyboard.press('Enter');
  await until(async () => expect(await versions().count()).toBe(2));
  expect(disk('글.md')).toContain('둘째 글');
  await openFile('둘.md');
  await app.page.getByText('아직 남긴 버전이 없습니다').waitFor();
  await openFile('글.md');
  await until(async () => expect(await versions().count()).toBe(2));
});

it('지난 버전과 견주고, 묻고 나서 되돌린다. 이력은 늘지 않는다', async () => {
  await versions().last().getByRole('button', { name: /버전 1/ }).click();
  await app.page.locator('.app-compare:visible').locator('.dd-editor').getByText('처음 글').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/document-versions.png' });
  // 견주는 동안에도 그 문서의 이력이 보인다
  await until(async () => expect(await versions().count()).toBe(2));
  await app.page.locator('.dv-tab', { hasText: '글.md' }).first().click();
  await versions().last().getByRole('button', { name: '이 버전으로 되돌리기' }).click();
  const dialog = app.page.getByRole('alertdialog');
  await dialog.getByText('버전으로 남기지 않은 글은 사라집니다').waitFor();
  await app.page.screenshot({ path: 'out/e2e/restore-ask.png' });
  await dialog.getByRole('button', { name: '취소' }).click();
  await dialog.waitFor({ state: 'hidden' });
  expect(disk('글.md')).toContain('둘째 글');
  await versions().last().getByRole('button', { name: '이 버전으로 되돌리기' }).click();
  await dialog.getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('글.md')).toBe('# 제목\n\n처음 글\n'));
  await until(async () => expect(await editor().innerText()).not.toContain('둘째 글'));
  expect(disk('둘.md')).toBe('다른 문서\n');
  expect(await versions().count()).toBe(2);
  expect(await app.page.getByRole('button', { name: '되돌리기 취소' }).count()).toBe(0);
  // 남겨 둔 버전으로는 언제든 다시 간다
  await versions().first().getByRole('button', { name: '이 버전으로 되돌리기' }).click();
  await dialog.getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('글.md')).toContain('둘째 글'));
});

it('버전의 이름을 바꾸고, 문서의 이름을 바꿔도 이력이 이어진다', async () => {
  const before = await versions().count();
  await versions().last().getByRole('button', { name: '이름 바꾸기' }).click();
  await app.page.getByRole('textbox', { name: '버전의 새 이름' }).fill('초안');
  await app.page.keyboard.press('Enter');
  await versions().last().getByText('초안').waitFor();
  await openFile('글.md');
  await app.page.getByRole('tree', { name: '파일' }).getByRole('treeitem', { name: '글.md', exact: true }).press('F2');
  await app.page.locator('.app-explorer input').fill('새 이름.md');
  await app.page.keyboard.press('Enter');
  await app.page.getByRole('tree', { name: '파일' }).getByRole('treeitem', { name: '새 이름.md', exact: true }).waitFor();
  await versions().last().getByText('초안').waitFor();
  expect(await versions().count()).toBe(before);
  await app.page.locator('.dv-tab', { hasText: '↔' }).first().click();
  await app.page.locator('.app-compare:visible').locator('.dd-editor').getByText('처음 글').first().waitFor();
  expect(await versions().count()).toBe(before);
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
