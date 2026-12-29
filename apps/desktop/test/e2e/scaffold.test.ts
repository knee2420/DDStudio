import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 목차 칸, 절만 보기, 아웃라인과 맞추기, 그래프
let app: RunningApp;
const DOC = '# 보고서\n\n머리말이다.\n\n## 시장\n\n시장은 넓다.\n\n### 국내\n\n국내 이야기.\n\n## 고객\n\n고객은 많다. [[메모]]\n';
beforeAll(async () => {
  app = await launchApp({ '보고서.md': DOC, '메모.md': '# 메모\n\n[[보고서]]\n', '외톨이.md': '# 외톨이\n' }, { plan: null });
  await app.page.getByRole('treeitem', { name: /^보고서/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-scaffold.png' });
  console.error(app.errors.join('\n').slice(0, 3000), read('보고서.md'));
});

const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const side = () => app.page.getByRole('complementary', { name: '글 옆의 칸' }).first();
const tree = () => side().getByRole('tree', { name: '목차' });
const row = (name: string) => tree().getByRole('treeitem').filter({ hasText: name });
const upgrade = () => app.page.locator('.app-upgrade');
const read = (name: string) => readFileSync(join(app.vault, name), 'utf8');
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const openDocument = async () => {
  await app.page.getByRole('treeitem', { name: /^보고서\.md/ }).click();
  await editor().waitFor();
};
const menu = async (name: string) => {
  await app.page.getByRole('button', { name: '더 보기', exact: true }).first().click();
  await app.page.getByRole('menuitem', { name }).click();
};

it('무료: 목차 칸과 그래프, 아웃라인 보내기는 안내만 한다', async () => {
  await signIn('무료');
  await openDocument();
  await app.page.getByRole('button', { name: '글 옆의 칸' }).click();
  await side().getByText('베이직부터 됩니다').waitFor();
  expect(await side().locator('.app-graph').count()).toBe(0);
  for (const open of [() => menu('목차를 아웃라인으로 보내기'), () => app.page.keyboard.press('Control+Shift+G')]) {
    await open();
    await upgrade().getByText('「베이직」부터').waitFor();
    await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
    await upgrade().waitFor({ state: 'detached' });
  }
  expect(existsSync(join(app.vault, '보고서.outline'))).toBe(false);
  await expect(callHost(app.page, 'workbench.mirrors.save', { records: [{ mirrorId: 'm', outlineUri: 'a.outline', nodeId: 'n', documentUri: 'a.md', text: '글' }] })).rejects.toThrow(/베이직부터/);
});

it('베이직: 이름을 고치고, 깊이를 바꾸고, 끌면 본문까지 옮겨진다', async () => {
  await signIn('베이직');
  await openDocument();
  await until(async () => expect(await tree().locator('.app-scaffold-title').allInnerTexts()).toEqual(['보고서', '시장', '국내', '고객']));
  await app.page.screenshot({ path: 'out/e2e/scaffold.png' });
  await row('고객').getByRole('button', { name: '고객', exact: true }).dblclick();
  await side().getByRole('textbox', { name: '절 이름' }).fill('손님');
  await app.page.keyboard.press('Enter');
  await until(() => expect(read('보고서.md')).toContain('## 손님\n\n고객은 많다.'));
  await row('손님').getByRole('button', { name: '손님', exact: true }).focus();
  await app.page.keyboard.press('Tab');
  await until(() => expect(read('보고서.md')).toContain('### 손님'));
  await row('손님').getByRole('button', { name: '손님', exact: true }).focus();
  await app.page.keyboard.press('Shift+Tab');
  await until(() => expect(read('보고서.md')).toContain('\n## 손님'));

  await row('손님').dragTo(row('시장'), { targetPosition: { x: 60, y: 3 } });
  await until(() => expect(read('보고서.md')).toMatch(/## 손님\n\n고객은 많다[\s\S]*## 시장\n\n시장은 넓다[\s\S]*### 국내/));
  await editor().click();
  await app.page.keyboard.press('Control+Z');
  await until(() => expect(read('보고서.md')).toMatch(/## 시장[\s\S]*### 국내[\s\S]*## 손님/));
});

it('절만 보면 나머지가 가려지고, 전체 보기로 돌아온다', async () => {
  await row('시장').getByRole('button', { name: '시장만 보기' }).click();
  const bar = app.page.getByRole('navigation', { name: '보고 있는 절' });
  await bar.waitFor();
  await editor().getByText('국내 이야기.').waitFor();
  expect(await editor().getByText('머리말이다.').isVisible()).toBe(false);
  expect(await editor().getByText('고객은 많다.').isVisible()).toBe(false);
  await app.page.screenshot({ path: 'out/e2e/section-zoom.png' });
  await bar.getByRole('button', { name: '전체 문서 보기' }).click();
  await editor().getByText('머리말이다.').waitFor();
});

it('아웃라인으로 보내면 제목이 불릿이 되고, 어느 쪽을 고쳐도 함께 바뀐다', async () => {
  await side().getByRole('button', { name: '아웃라인으로 보내기' }).click();
  await until(() => expect(read('보고서.outline')).toContain('국내'));
  await app.page.locator('.dd-outline').getByText('시장').waitFor();
  await openDocument();
  await row('시장').getByRole('button', { name: '시장', exact: true }).dblclick();
  await side().getByRole('textbox', { name: '절 이름' }).fill('시장 규모');
  await app.page.keyboard.press('Enter');
  await until(() => expect(read('보고서.outline')).toContain('시장 규모'));
  await app.page.locator('.dd-outline [contenteditable]').filter({ hasText: '국내' }).first().click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 시장');
  await until(() => expect(read('보고서.md')).toContain('### 국내 시장'));
  await app.page.screenshot({ path: 'out/e2e/scaffold-mirror.png' });
});

it('그래프: 작은 것과 큰 것이 링크를 그리고, 전체와 둘레를 바꾼다', async () => {
  const small = side().locator('.app-graph');
  await until(async () => expect(await small.getAttribute('data-nodes')).toBe('2'));
  await side().getByRole('button', { name: '둘레', exact: true }).click();
  await until(async () => expect(Number(await small.getAttribute('data-nodes'))).toBe(4));
  await side().getByRole('button', { name: '그래프 크게 보기' }).click();
  const tab = app.page.locator('.app-graph-tab');
  await until(async () => expect(await tab.locator('.app-graph').getAttribute('data-links')).toBe('2'));
  await app.page.waitForTimeout(800);
  await app.page.screenshot({ path: 'out/e2e/note-graph.png' });
  await tab.getByRole('button', { name: '지금 문서의 둘레' }).click();
  await until(async () => expect(await tab.locator('.app-graph').getAttribute('data-nodes')).toBe('2'));
  expect(app.errors).toEqual([]);
});
