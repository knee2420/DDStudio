import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 파일을 문서 위로 끄는 동안의 화면. 놓은 결과만 보면 글이 가려져 있어도 모른다
let app: RunningApp;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const TEXT = Array.from({ length: 12 }, (_, index) => `문단 ${index}\n`).join('\n');
beforeAll(async () => {
  app = await launchApp({ '글.md': TEXT, '딴글.md': '딴 문단\n', '점.png': PIXEL, '참고.md': '참고\n' });
  for (const name of ['딴글', '글']) {
    await file(name).dblclick();
    await until(async () => expect(await active()).toBe(`${name}.md`));
  }
  await app.page.locator('.app-block-editor:visible').getByText('문단 5', { exact: true }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-fileDrag.png' });
  await app.page.mouse.up();
});
const file = (name: string) => app.page.locator('.app-explorer').getByRole('treeitem', { name: new RegExp(`^${name}\\.`) }).first();
const active = () => app.page.locator('.dv-active-group .dv-active-tab .dd-ws-tab-title').first().innerText();
const saved = (name = '글') => readFileSync(join(app.vault, `${name}.md`), 'utf8');
const line = () => app.page.locator('.dd-drop-line');
/** 화면을 나누는 틀이 칸을 덮은 것 */
const cover = () => app.page.locator('.dv-drop-target-dropzone:visible');
const pane = async (at = 0) => (await app.page.locator('.dv-content-container:visible').nth(at).boundingBox())!;
const grab = async (name: string) => {
  const box = (await file(name).boundingBox())!;
  await app.page.mouse.move(box.x + 40, box.y + box.height / 2);
  await app.page.mouse.down();
  await app.page.mouse.move(box.x + 52, box.y + box.height / 2 + 6, { steps: 4 });
};
/** 그 자리로 끌고 가서 잠깐 머문다. 멈춰 있어도 신호는 계속 온다 */
const hold = async (x: number, y: number) => {
  await app.page.mouse.move(x, y, { steps: 8 });
  await app.page.waitForTimeout(250);
  await app.page.mouse.move(x + 1, y);
  await app.page.waitForTimeout(100);
};
const middle = async (at = 0) => {
  const { x, y, width, height } = await pane(at);
  return [x + width / 2, y + height / 2] as const;
};

it.each(['왼쪽', '오른쪽', '아래', '탭', '탭 줄의 빈 곳'])('%s에서 들어와도 글이 보이고, 놓을 자리가 보인다', async (way) => {
  const { x, y, width, height } = await pane();
  const from = { 왼쪽: [x + 15, y + height / 2], 오른쪽: [x + width - 15, y + height / 2], 아래: [x + width / 2, y + height - 15], 탭: [x + 60, y - 15], '탭 줄의 빈 곳': [x + width - 200, y - 15] }[way]!;
  const before = (saved().match(/점\.png/g) ?? []).length;
  await grab('점');
  await hold(from[0]!, from[1]!);
  await hold(...(await middle()));
  expect(await cover().count()).toBe(0);
  expect(await line().count()).toBe(1);
  if (way === '왼쪽') await app.page.screenshot({ path: 'out/e2e/file-drag-in.png' });
  await app.page.mouse.up();
  await until(() => expect(saved().match(/점\.png/g)).toHaveLength(before + 1));
  expect(await cover().count() + (await line().count())).toBe(0);
  expect(await active()).toBe('글.md');
});

it('가장자리에서는 나눌 자리가 비쳐 보이고, 안으로 들어오면 걷힌다', async () => {
  const { x, y, width, height } = await pane();
  await grab('점');
  await hold(...(await middle()));
  await hold(x + width - 15, y + height / 2);
  expect(await cover().count()).toBe(1);
  expect(await line().count()).toBe(0);
  const color = await cover().locator('.dv-drop-target-selection').evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(color).toMatch(/\/ 0?\.14\)$|, 0?\.14\)$/);
  await app.page.screenshot({ path: 'out/e2e/file-drag-edge.png' });
  await hold(...(await middle()));
  expect(await cover().count()).toBe(0);
  await hold(x - 100, y + height - 60);
  expect(await cover().count() + (await line().count())).toBe(0);
  await app.page.mouse.up();
});

it('끌다가 Esc를 누르면 아무것도 남지 않는다', async () => {
  const before = saved();
  for (const isEdge of [false, true]) {
    const { x, y, height } = await pane();
    await grab('점');
    await (isEdge ? hold(x + 15, y + height / 2) : hold(...(await middle())));
    await app.page.keyboard.press('Escape');
    await app.page.mouse.up();
    await until(async () => expect(await cover().count() + (await line().count())).toBe(0));
  }
  await app.page.waitForTimeout(600);
  expect(saved()).toBe(before);
});

it('채팅 칸에 끌다가 그만두면 받는다는 표시가 걷히고, 놓으면 붙는다', async () => {
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  const chat = app.page.locator('.app-chat');
  const box = (await chat.locator('textarea.agent-input').boundingBox())!;
  const at = [box.x + 40, box.y + 10] as const;
  await grab('참고');
  await hold(...at);
  expect(await chat.getAttribute('data-drop')).not.toBeNull();
  expect(await cover().count() + (await line().count())).toBe(0);
  await app.page.keyboard.press('Escape');
  await app.page.mouse.up();
  await until(async () => expect(await chat.getAttribute('data-drop')).toBeNull());
  await grab('참고');
  await hold(...at);
  await app.page.mouse.up();
  await chat.locator('.agent-composer').getByRole('list', { name: '붙인 것' }).getByText('참고.md').first().waitFor();
  await until(async () => expect(await chat.getAttribute('data-drop')).toBeNull());
  await app.page.keyboard.press('Control+Alt+b');
});

it('Alt를 누르면 선 대신 탭으로 연다는 표시가 뜬다', async () => {
  await app.page.keyboard.down('Alt');
  await grab('참고');
  await hold(...(await middle()));
  expect(await cover().count()).toBe(1);
  expect(await line().count()).toBe(0);
  await app.page.mouse.up();
  await app.page.keyboard.up('Alt');
  await until(async () => expect(await active()).toBe('참고.md'));
  await until(async () => expect(await cover().count()).toBe(0));
});

it('나란히 연 두 칸을 오가도 덮개가 남지 않고, 놓은 칸에 들어간다', async () => {
  await file('글').click();
  await grab('딴글');
  const { x, y, width, height } = await pane();
  await hold(x + width - 15, y + height / 2);
  await app.page.mouse.up();
  await until(async () => expect(await app.page.locator('.dv-content-container:visible').count()).toBe(2));
  await app.page.locator('.app-block-editor:visible').getByText('딴 문단').waitFor();
  await grab('참고');
  for (const at of [0, 1, 0, 1]) {
    await hold(...(await middle(at)));
    expect(await cover().count()).toBe(0);
    expect(await line().count()).toBe(1);
  }
  await app.page.screenshot({ path: 'out/e2e/file-drag-two.png' });
  await app.page.mouse.up();
  await until(() => expect(saved('딴글')).toContain('[[참고]]'));
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
