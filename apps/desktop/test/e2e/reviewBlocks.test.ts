import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 한 줄로 닫는 목차 뒤에 콜아웃, 체크 목록, 문단이 이어진다
const before = '# 보고\n\n:::toc :::\n\n:::callout {type="tip" title="알림"}\n\n안쪽 첫 글은 옛 글\n\n안쪽 둘째 글은 옛 글\n\n:::\n\n- [ ] 첫 할 일은 옛 글\n- [ ] 둘째 할 일은 그대로\n\n끝 문단은 옛 글\n';
const after = before.replaceAll('옛 글', '새 글');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '보고.md': before, '거절.md': '옛 글\n', '승인.md': '옛 글\n', '빈줄.md': '같은 글\n' });
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  const hunk = { hunkId: 'h', batchId: 'b', taskId: 't', target: { uri: '보고.md', label: '본문' }, before: '', after: '', as: 'edit', reason: '말을 고침', refs: [], group: null, status: 'waiting' };
  await callHost(app.page, 'workbench.review.save', { uri: '보고.md', review: { uri: '보고.md', version: 'v', before, after, hunks: [hunk], skipped: [] } });
  for (const [uri, was, now] of [['거절.md', '옛 글\n', '새 글\n\n더한 글\n\n'], ['승인.md', '옛 글\n', '새 글\n\n더한 글\n\n'], ['빈줄.md', '같은 글\n', '같은 글\n\n']] as const)
    await callHost(app.page, 'workbench.review.save', { uri, review: { uri, version: 'v', before: was, after: now, hunks: [{ ...hunk, target: { uri, label: '본문' } }], skipped: [] } });
  await app.restart();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-review-blocks.png' }))));

const disk = (uri = '보고.md') => readFileSync(join(app.vault, uri), 'utf8');
const bar = () => app.page.getByRole('toolbar', { name: '에이전트가 고친 곳' });
const hunks = () => app.page.locator('.app-hunk');
const hunk = (text: string) => hunks().getByRole('group', { name: new RegExp(text) });

it('목차 뒤의 글을 뭉치지 않고, 콜아웃 안의 글과 할 일을 하나씩 보인다', async () => {
  await app.page.getByRole('treeitem', { name: /보고/ }).click();
  await bar().getByText('고친 곳 4').waitFor();
  await until(async () => expect(await hunks().count()).toBe(4));
  await bar().locator('.app-change-count').click();
  await app.page.locator('.app-change-list .app-change').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/review-blocks.png' });
});

it('콜아웃 안의 글 하나만 승인하고 다른 하나는 거절한다', async () => {
  await hunk('안쪽 첫 글').getByRole('button', { name: '승인' }).click();
  await until(() => expect(disk()).toBe(before.replace('안쪽 첫 글은 옛', '안쪽 첫 글은 새')));
  await bar().getByText('고친 곳 3').waitFor();
  await hunk('안쪽 둘째 글').getByRole('button', { name: '거절' }).click();
  await app.page.locator('.app-document .bn-editor').getByText('안쪽 둘째 글은 옛 글').waitFor();
  await bar().getByText('고친 곳 2').waitFor();
});

it('빈 줄 차이는 따로 묻지 않는다. 하나씩 모두 거절하면 처음 글로 돌아간다', async () => {
  await app.page.getByRole('treeitem', { name: /거절/ }).click();
  await bar().getByText('고친 곳 2').waitFor();
  await hunk('새 글').getByRole('button', { name: '거절' }).click();
  await bar().getByText('고친 곳 1').waitFor();
  await hunk('더한 글').getByRole('button', { name: '거절' }).click();
  await until(() => expect(disk('거절.md')).toBe('옛 글\n'));
  await until(async () => expect(await bar().count()).toBe(0));
});

it('하나를 승인하고 나머지를 거절해도 빈 변경이 남지 않는다', async () => {
  await app.page.getByRole('treeitem', { name: /승인/ }).click();
  await bar().getByText('고친 곳 2').waitFor();
  await hunk('새 글').getByRole('button', { name: '승인' }).click();
  await bar().getByText('고친 곳 1').waitFor();
  await hunk('더한 글').getByRole('button', { name: '거절' }).click();
  await until(() => expect(disk('승인.md').trimEnd()).toBe('새 글'));
  await until(async () => expect(await bar().count()).toBe(0));
});

it('빈 줄만 달라졌으면 그렇다고 보이고, 거절하면 되돌린다', async () => {
  await app.page.getByRole('treeitem', { name: /빈줄/ }).click();
  await bar().getByText('고친 곳 1').waitFor();
  if (!(await app.page.locator('.app-change-list').isVisible())) await bar().locator('.app-change-count').click();
  const change = app.page.locator('.app-change-list .app-change').filter({ hasText: '줄바꿈이나 빈 줄만 달라졌습니다' });
  await change.waitFor();
  await app.page.screenshot({ path: 'out/e2e/blank-change.png' });
  await change.getByRole('button', { name: '거절' }).click();
  await until(() => expect(disk('빈줄.md')).toBe('같은 글\n'));
  await until(async () => expect(await bar().count()).toBe(0));
});

it('버전 비교도 콜아웃 안을 같은 자리에서 나눈다', async () => {
  await app.page.getByRole('treeitem', { name: /보고/ }).click();
  await hunk('첫 할 일').getByRole('button', { name: '승인' }).click();
  await hunk('끝 문단').getByRole('button', { name: '승인' }).click();
  await app.page.locator('.bn-editor').getByText('끝 문단은 새 글').click();
  await app.page.getByRole('button', { name: /^변경 사항( \(\d+\))?$/ }).first().click();
  await app.page.getByRole('button', { name: '커밋', exact: true }).click();
  await app.page.getByText(/커밋했습니다/).first().waitFor();
  writeFileSync(join(app.vault, '보고.md'), disk().replace('안쪽 둘째 글은 옛 글', '안쪽 둘째 글은 고친 글').replace('둘째 할 일은 그대로', '둘째 할 일은 바뀜'));
  await app.page.locator('.app-changes').getByRole('treeitem', { name: /보고/ }).click();
  const compare = app.page.locator('.app-compare');
  const now = compare.locator('.dd-diff-pane').last();
  // 콜아웃은 통째로 칠하지 않고, 안의 바뀐 글만 원래 상자 안에서 칠한다
  await now.locator('.dd-callout [data-change]').getByText('안쪽 둘째 글은').waitFor();
  await until(async () => expect(await now.locator('[data-change]').count()).toBe(2));
  await until(async () => expect(await now.locator('ins.dd-diff-word').allInnerTexts()).toEqual(['고친', '바뀜']));
  await app.page.screenshot({ path: 'out/e2e/compare-blocks.png' });
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
