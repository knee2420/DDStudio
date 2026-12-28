import type { Locator } from 'playwright';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

const rows = Array.from({ length: 200 }, (_, index) => ({ id: `row${index}`, text: `불릿 ${index}`, children: [] }));

let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({
    '긴 목록.outline': JSON.stringify({ version: '1.0.0', id: 'long', title: '긴 목록', rootNodes: rows }),
    '긴 글.md': `# 하나\n\n# 둘\n\n${Array.from({ length: 120 }, (_, index) => `문단 ${index}`).join('\n\n')}\n`,
  });
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: `out/e2e/failed-${task.name.slice(0, 12)}.png` }))));

const tab = (name: string) => app.page.locator('.dv-tab', { hasText: name });
const list = () => app.page.locator('.dd-outline-scroll:visible');
const page = () => app.page.locator('.app-document-scroll:visible');
const bullet = (index: number) => list().getByText(`불릿 ${index}`, { exact: true });

/** 첫 줄에서 점과 글자가 놓인 자리 */
const places = async () => {
  const row = list().locator('.dd-outline-row').first();
  const [dot, text] = await Promise.all([row.locator('.dd-outline-dot').boundingBox(), row.locator('.dd-outline-text').boundingBox()]);
  return { dot: dot!.x, dotEnd: dot!.x + dot!.width, text: text!.x };
};

const scrollOf = (area: Locator) => area.evaluate((element) => (element as unknown as { scrollTop: number }).scrollTop);
const scrollTo = async (area: Locator, top: number) => {
  await area.evaluate((element, to) => void ((element as unknown as { scrollTop: number }).scrollTop = to), top);
  // 스크롤했다는 알림은 다음에 그릴 때 온다
  await app.page.waitForTimeout(100);
};

it('마크다운을 연 뒤에도 아웃라인의 점이 글자 앞에 있다', async () => {
  await app.page.getByRole('treeitem', { name: '긴 목록.outline' }).click();
  await bullet(0).waitFor();
  const before = await places();
  expect(before.dotEnd).toBeLessThanOrEqual(before.text);

  await app.page.getByRole('treeitem', { name: '긴 글.md' }).click();
  // 옆 목차의 스타일까지 들어온 뒤에 본다
  await app.page.locator('.app-document:visible nav').first().waitFor();
  await tab('긴 목록').click();
  await bullet(0).waitFor();
  expect(await places()).toEqual(before);
});

it('탭을 오가도 아웃라인이 보던 자리에 그대로 있다', async () => {
  await scrollTo(list(), 2400);
  await bullet(100).waitFor();
  // 줄의 높이를 재면서 조금 움직인다. 멈춘 자리를 기준으로 삼는다
  await app.page.waitForTimeout(300);
  const [top, before] = [await scrollOf(list()), await bullet(100).boundingBox()];
  expect(top).toBeGreaterThan(2000);
  await tab('긴 글').click();
  await app.page.getByText('문단 0', { exact: true }).waitFor();
  await tab('긴 목록').click();
  await list().waitFor();
  await until(async () => expect(await scrollOf(list())).toBe(top));
  expect(await bullet(100).boundingBox()).toEqual(before);
});

it('탭을 오가도 마크다운이 보던 자리에 그대로 있다', async () => {
  const first = app.page.locator('.bn-editor:visible').getByText('문단 0', { exact: true });
  await tab('긴 글').click();
  await first.waitFor();
  await scrollTo(page(), 900);
  expect(await scrollOf(page())).toBe(900);
  await tab('긴 목록').click();
  await list().waitFor();
  await tab('긴 글').click();
  await first.waitFor();
  await until(async () => expect(await scrollOf(page())).toBe(900));
});

it('화면에서 난 오류가 없다', () => {
  expect(app.errors).toEqual([]);
});
