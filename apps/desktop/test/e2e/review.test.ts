import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

const before = '# 보고\n\n첫 문단은 옛 글\n\n둘째 문단은 옛 글\n\n셋째 문단은 옛 글\n';
const after = before.replaceAll('옛 글', '새 글');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '보고.md': before, '다른.md': '다른 문서\n' });
  // 에이전트가 고쳐 둔 것을, 화면이 쓰는 그 통로로 보관한다
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  const hunk = { hunkId: 'h', batchId: 'b', taskId: 't', target: { uri: '보고.md', label: '본문' }, before: '', after: '', as: 'edit', reason: '말을 고침', refs: [], group: null, status: 'waiting' };
  await callHost(app.page, 'workbench.review.save', { uri: '보고.md', review: { uri: '보고.md', version: 'v', before, after, hunks: [hunk], skipped: [] } });
  await app.restart();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-review.png' }))));

const disk = () => readFileSync(join(app.vault, '보고.md'), 'utf8');
const bar = () => app.page.getByRole('toolbar', { name: '에이전트가 고친 곳' });
const open = (name: string) => app.page.getByRole('treeitem', { name: new RegExp(name) }).click();

it('껐다 켜도 승인 대기가 남고, 파일은 아직 옛 글이다', async () => {
  await until(async () => expect(await app.page.getByRole('treeitem', { name: /보고/ }).innerText()).toMatch(/1/));
  await open('보고');
  await bar().getByText('고친 곳 3').waitFor();
  await app.page.locator('.app-document').getByText('첫 문단은 새 글').waitFor();
  await until(async () => expect(await app.page.locator('.app-hunk').count()).toBe(3));
  expect(await app.page.locator('.app-scroll-map button').count()).toBe(3);
  expect(disk()).toBe(before);
});

it('다음으로 옮겨 가며 전의 글을 보고, 하나만 승인한다', async () => {
  await bar().getByRole('button', { name: '다음 고친 곳' }).click();
  await bar().getByText('1/3').waitFor();
  await app.page.locator('.app-hunk[data-active] del').getByText('첫 문단은 옛 글').waitFor();
  await bar().locator('.app-change-count').click();
  await app.page.locator('.app-change-list .app-change').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/review.png' });
  await app.page.locator('.app-hunk').first().getByRole('button', { name: '승인' }).click();
  await until(() => expect(disk()).toBe(before.replace('첫 문단은 옛', '첫 문단은 새')));
  await bar().getByText('고친 곳 2').waitFor();
});

it('하나를 거절하면 화면만 옛 글로 돌아간다', async () => {
  await app.page.locator('.app-hunk').first().getByRole('button', { name: '거절' }).click();
  await app.page.locator('.bn-editor').getByText('둘째 문단은 옛 글').waitFor();
  await bar().getByText('고친 곳 1').waitFor();
});

it('승인하기 전에 사람이 쓴 글은 바로 파일에 들어간다', async () => {
  await app.page.locator('.bn-editor').getByText('둘째 문단은 옛 글').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 내가 씀');
  await until(() => expect(disk()).toContain('둘째 문단은 옛 글 내가 씀'));
  expect(disk()).toContain('셋째 문단은 옛 글');
  await bar().getByText('고친 곳 1').waitFor();
});

it('모두 승인하고, 되살리면 다시 승인 대기다. 사람이 쓴 글은 남는다', async () => {
  await bar().getByRole('button', { name: '모두 승인' }).click();
  await until(() => expect(disk()).toContain('셋째 문단은 새 글'));
  await bar().waitFor({ state: 'detached' });
  await app.page.locator('.bn-editor').click();
  await app.page.keyboard.press('Control+Alt+z');
  await bar().getByText('고친 곳 1').waitFor();
  await until(() => expect(disk()).toContain('셋째 문단은 옛 글'));
  expect(disk()).toContain('내가 씀');
  await bar().getByRole('button', { name: '모두 거절' }).click();
  await bar().waitFor({ state: 'detached' });
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
