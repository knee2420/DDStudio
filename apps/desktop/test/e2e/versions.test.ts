import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => void (app = await launchApp({ '글.md': '# 제목\n\n처음 글\n', '다른 글.md': '그대로\n' })));
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: `out/e2e/failed-${task.name.slice(0, 12)}.png` }))));

const disk = (path: string) => readFileSync(join(app.vault, path), 'utf8');
const write = (path: string, text: string) => writeFileSync(join(app.vault, path), text);
const editor = () => app.page.locator('.app-document:visible .bn-editor').first();
const toast = (text: string | RegExp) => app.page.getByText(text).first().waitFor();
const view = (name: string) => app.page.getByRole('button', { name: new RegExp(`^${name}( \\(\\d+\\))?$`) }).first().click();

it('Ctrl+S는 쓰던 글까지 버전으로 남긴다', async () => {
  await app.page.getByRole('treeitem', { name: '글.md', exact: true }).click();
  await editor().getByText('처음 글').click();
  await app.page.keyboard.press('Control+s');
  await toast('버전을 저장했습니다 · 첫 버전');
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 그리고 둘째 글');
  await app.page.keyboard.press('Control+s');
  await toast('버전을 저장했습니다 · 글 고침');
  await until(() => expect(disk('글.md')).toContain('둘째 글'));
  await view('버전');
  await until(async () => expect(await app.page.locator('.dd-vc-timeline li').count()).toBe(2));
});

it('바꾸면 파일 목록과 버전 화면에 표시된다', async () => {
  write('새 글.md', '새로\n');
  write('다른 글.md', '고침\n');
  await app.page.getByText('마지막 버전에서 바뀐 것 2').waitFor();
  await view('파일');
  const marked = app.page.getByRole('treeitem', { name: /다른 글/ });
  await until(async () => expect(await marked.innerText()).toContain('M'));
  expect(await app.page.getByRole('treeitem', { name: /새 글/ }).innerText()).toContain('A');
});

it('두 모습을 견주어 본다', async () => {
  await view('버전');
  await app.page.locator('.app-versions section').first().getByRole('button', { name: /다른 글/ }).click();
  await app.page.locator('.app-compare').getByText('그대로').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/versions.png' });
});

it('첫 버전으로 되돌리고, 다시 돌아온다', async () => {
  await app.page.locator('.dd-vc-timeline li').last().getByRole('button', { name: /되돌|복원/ }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
  await until(() => expect(disk('글.md')).toBe('# 제목\n\n처음 글\n'));
  await until(() => expect(disk('다른 글.md')).toBe('그대로\n'));
  await until(() => expect(existsSync(join(app.vault, '새 글.md'))).toBe(false));
  await app.page.getByRole('button', { name: '되돌리기 취소' }).click();
  await until(() => expect(disk('글.md')).toContain('둘째 글'));
  await until(() => expect(disk('새 글.md')).toBe('새로\n'));
});

it('같은 곳을 바깥에서도 고치면 고르게 한다', async () => {
  await app.page.locator('.dv-tab', { hasText: '글.md' }).first().click();
  await editor().getByText('처음 글').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type('!내가');
  write('글.md', '# 제목\n\n바깥에서 고친 글\n');
  const conflict = app.page.getByRole('region', { name: '겹친 곳 고르기' });
  await conflict.waitFor();
  await app.page.screenshot({ path: 'out/e2e/conflict.png' });
  await conflict.getByRole('button', { name: /이 창에서 쓴 글/ }).first().click();
  await conflict.getByRole('button', { name: '이대로 저장' }).click();
  await until(() => expect(disk('글.md')).toContain('!내가'));
  await conflict.waitFor({ state: 'detached' });
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
