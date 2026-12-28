import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

const samples = resolve(import.meta.dirname, '../../../../packages/renderer/dev/samples');
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 글\n\n매출은 1,240억이다.\n' }, { copy: { '보고서.pdf': join(samples, 'report.pdf') } });
  await app.page.getByRole('treeitem', { name: /보고서/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-sources.png' }))));

const legend = () => app.page.getByRole('toolbar', { name: '마킹' });
const card = () => app.page.locator('.app-source-card');
const showSourceCard = async () => {
  await app.page.getByRole('button', { name: /오른쪽 칸/ }).click();
  await app.page.getByRole('tab', { name: '자료' }).click();
};

it('PDF를 열면 원문이 그려지고, 알아본 글이 옆에 나온다', async () => {
  await app.page.getByRole('treeitem', { name: /보고서/ }).click();
  await app.page.locator('.app-source .renderer-pdf').waitFor();
  await legend().waitFor();
  await showSourceCard();
  await card().getByText('보고서.pdf').waitFor();
  await until(async () => expect(await card().locator('.app-piece-list li').count()).toBeGreaterThan(3));
});

it('알아본 글을 바로잡으면 남는다', async () => {
  const first = card().locator('.app-piece-list li').first();
  await first.getByRole('button').click();
  await first.getByRole('textbox').fill('사람이 고친 첫 줄');
  await first.getByRole('textbox').press('Enter');
  await card().getByText('사람이 고친 첫 줄').waitFor();
  await card().getByText('사람이 고침').waitFor();
});

it('마킹하면 원문 위에 색으로 보이고, 벌을 숨기고 켠다', async () => {
  const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: ((await callHost(app.page, 'workbench.source.load', { target: { uri: '보고서.pdf', label: '' } })) as { source: { sourceId: string } }).source.sourceId, page: 1 })) as { pieces: { text: string; anchor: unknown }[] };
  await callHost(app.page, 'workbench.marks.save', { target: { uri: '보고서.pdf', label: '' }, add: [{ labelId: 'important', anchor: pieces[1]!.anchor, quote: pieces[1]!.text }] });
  await legend().getByText('중요 1').waitFor();
  await app.page.locator('.renderer-marker[data-tone="warning"][data-shape="highlight"]').first().waitFor();
  expect(await app.page.getByRole('navigation', { name: '마킹한 자리' }).getByRole('button').count()).toBe(1);
  await app.page.screenshot({ path: 'out/e2e/sources-pdf.png' });
  await legend().getByRole('button', { name: /내 마킹 \(1\)/ }).click();
  await app.page.getByRole('menuitem', { name: '모두 숨기기' }).click();
  await app.page.locator('.renderer-marker').first().waitFor({ state: 'detached' });
  await legend().getByRole('button', { name: '마킹 숨김' }).click();
  await app.page.getByRole('menuitem', { name: /내 마킹/ }).click();
  await app.page.locator('.renderer-marker').first().waitFor();
  await until(async () => expect(await app.page.getByRole('treeitem', { name: /보고서/ }).getAttribute('title').catch(() => null) ?? (await app.page.getByRole('treeitem', { name: /보고서/ }).innerHTML())).toMatch(/마킹 1곳/));
});

it('밖의 글을 끌어다 놓으면 사본으로 들어오고, 고른 글을 짚고 지운다', async () => {
  await app.page.locator('.app-source-list').dispatchEvent('drop', {
    dataTransfer: await app.page.evaluateHandle(`(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['# 밖의 글\\n\\n첫 문장은 매출이 1,240억이다. 둘째 문장이다.\\n'], '밖의 글.md'));
      return transfer;
    })()`),
  });
  await app.page.locator('.app-source-list li').locator('button').first().click();
  const piece = app.page.locator('.app-pieces p').getByText('첫 문장은');
  await piece.waitFor();
  await piece.click({ clickCount: 3 });
  await legend().last().getByRole('button', { name: '인용' }).click();
  const marked = app.page.locator('.app-pieces mark');
  await marked.first().waitFor();
  expect(await marked.first().getAttribute('data-shape')).toBe('underline');
  await marked.first().click();
  await app.page.screenshot({ path: 'out/e2e/sources-outside.png' });
  await legend().last().getByRole('button', { name: '마킹 지우기' }).click();
  await marked.first().waitFor({ state: 'detached' });
});

it('목록에서 빼면 사본도 없어진다. 껐다 켜도 마킹은 남아 있다', async () => {
  const folder = await app.electron.evaluate(({ app: electron }) => electron.getPath('userData'));
  const copies = () => readdirSync(join(folder, 'sources'), { recursive: true }).filter((name) => String(name).endsWith('.md'));
  expect(copies()).toHaveLength(1);
  await app.page.getByRole('button', { name: '밖의 글.md 빼기' }).click();
  await app.page.getByRole('button', { name: '정말 빼기' }).click();
  await until(() => expect(copies()).toHaveLength(0));
  await app.restart();
  await app.page.getByRole('treeitem', { name: /보고서/ }).click();
  await legend().first().getByText('중요 1').waitFor();
  expect(readFileSync(join(app.vault, '글.md'), 'utf8')).toBe('# 글\n\n매출은 1,240억이다.\n');
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
