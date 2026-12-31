import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// 문서에서 고른 블록이 입력칸에 잡히고, 에이전트가 그 자리만 고치는지. 진짜 마우스로 고른다
let app: RunningApp;
const TEXT = '# 제목\n\n가 문단\n\n나 문단\n\n![[점.png|80]]\n\n다 문단\n\n- 하나\n- 둘\n\n라 문단\n';
beforeAll(async () => {
  app = await launchApp({ '글.md': TEXT, '딴글.md': '딴 문단\n', '목록.outline': JSON.stringify({ version: '1.0.0', id: 'o1', title: '목록', rootNodes: [{ id: 'o1', text: '안건 하나', children: [] }, { id: 'o2', text: '안건 둘', children: [] }, { id: 'o3', text: '안건 셋', children: [] }] }), '점.png': PIXEL }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await text('라 문단').waitFor();
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await input().waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-composerBlocks.png' }))));

const chat = () => app.page.locator('.app-chat');
const input = () => chat().locator('textarea.agent-input');
const chips = () => chat().locator('.agent-composer').getByRole('list', { name: '붙인 것' }).getByRole('listitem');
const picked = () => chat().locator('.agent-composer .app-chips > li[data-picked]');
const replies = () => chat().locator('.agent-message[data-role="assistant"]');
const editor = () => app.page.locator('.app-block-editor .bn-editor:visible').first();
const text = (name: string) => editor().getByText(name, { exact: true }).first();
const selected = () => editor().locator('[data-block-selected="true"]');
const disk = () => readFileSync(join(app.vault, '글.md'), 'utf8');
const send = async (...lines: string[]) => {
  await input().fill(lines.join('\n'));
  await input().press('Enter');
};
/** 왼쪽 여백에서 끌어 from부터 to까지 고른다 */
const marquee = async (from: string, to: string) => {
  const [first, last] = [(await text(from).boundingBox())!, (await text(to).boundingBox())!];
  // 손잡이보다 더 왼쪽에서
  await app.page.mouse.move(first.x - 110, first.y + 4);
  await app.page.mouse.down();
  await app.page.mouse.move(last.x + 60, last.y + last.height - 6, { steps: 8 });
  await app.page.mouse.up();
};

it('블록을 고르면 저절로 잡히고, 채팅을 눌러도 풀리지 않는다', async () => {
  await marquee('가 문단', '나 문단');
  await picked().getByText('블록 2개 · 글.md').waitFor();
  await picked().getByRole('button', { name: '가 문단 나 문단', exact: true }).waitFor();
  await input().click();
  await input().fill('이 두 문단');
  expect(await picked().count()).toBe(1);
  expect(await selected().count()).toBe(2);
  await app.page.screenshot({ path: 'out/e2e/composer-picked.png' });
});

it('다른 것을 고르면 따라 바뀌고, 풀면 사라진다', async () => {
  await marquee('다 문단', '다 문단');
  await picked().getByText('블록 1개 · 글.md').waitFor();
  await picked().getByRole('button', { name: '다 문단', exact: true }).waitFor();
  await text('라 문단').click();
  await until(async () => expect(await chips().count()).toBe(0));
});

it('글자를 골라도 잡히고, 말을 쓰러 가면 문서 위에 칠해 둔다', async () => {
  await text('라 문단').click({ clickCount: 3 });
  await picked().getByText('라 문단').waitFor();
  await input().click();
  await until(async () => expect(await app.page.evaluate(() => CSS.highlights.get('app-attached')?.size ?? 0)).toBe(1));
  expect(await picked().count()).toBe(1);
  await picked().getByRole('button', { name: '라 문단 빼기' }).click();
  await until(async () => expect(await chips().count()).toBe(0));
});

it('채팅을 닫으면 칠한 것도 걷는다', async () => {
  await text('라 문단').click({ clickCount: 3 });
  await picked().waitFor();
  const painted = () => app.page.evaluate(() => CSS.highlights.get('app-attached')?.size ?? 0);
  await until(async () => expect(await painted()).toBe(1));
  await app.page.keyboard.press('Control+Alt+b');
  await chat().waitFor({ state: 'hidden' });
  await until(async () => expect(await painted()).toBe(0));
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await picked().getByText('라 문단').waitFor();
  await picked().getByRole('button', { name: '라 문단 빼기' }).click();
});

it('붙여 두면 다른 곳을 더 고를 수 있다', async () => {
  await marquee('가 문단', '나 문단');
  await until(async () => expect(await picked().first().innerText()).toContain('가 문단 나 문단'));
  await picked().getByRole('button', { name: /붙여 두기$/ }).click();
  await until(async () => expect(await selected().count()).toBe(0));
  await marquee('라 문단', '라 문단');
  await picked().getByText('블록 1개 · 글.md').waitFor();
  expect(await chips().count()).toBe(2);
  await app.page.screenshot({ path: 'out/e2e/composer-many.png' });
});

it('에이전트는 고른 블록을 모두 고칠 수 있고, 밖은 막힌다. 보낸 말에 남고 입력칸은 비워진다', async () => {
  const edit = (id: string, find: string) => `document.applyBlocks {"uri":"글.md","snapshotId":"\${1.content.snapshotId}","batchId":"${id}","reason":"말을 바꿈","operations":[{"op":"replaceText","nodeId":"\${1.content.blocks.${find === '나' ? 2 : 4}.nodeId}","find":"${find} 문단","replace":"${find} 새글"}]}`;
  await send('document.inspectBlocks {"uri":"글.md"}', edit('b1', '다'), edit('b2', '나'));
  await chat().locator('.agent-message[data-role="user"]').getByText('블록 2개 · 글.md').waitFor();
  await until(async () => expect(await chips().count()).toBe(0));
  expect(await selected().count()).toBe(0);
  await replies().last().getByText(/고칠 곳으로 고르지 않은 자리입니다/).first().waitFor();
  await replies().last().getByText(/곳 바꿈 · 승인 대기/).first().waitFor();
  await app.page.getByRole('toolbar', { name: '에이전트가 고친 곳' }).getByRole('button', { name: '모두 승인' }).click();
  await until(() => expect(disk()).toBe(TEXT.replace('나 문단', '나 새글')));
});

it('손잡이 메뉴와 단축키로도 붙인다. 글이 없는 그림도 된다', async () => {
  await editor().locator('img').first().hover();
  await app.page.getByRole('button', { name: '블록 메뉴 열기' }).click();
  await app.page.getByRole('menuitem', { name: '대화에 붙이기' }).click();
  await chips().getByText('블록 1개 · 글.md').waitFor();
  await marquee('하나', '둘');
  await picked().getByText('블록 2개 · 글.md').waitFor();
  await app.page.keyboard.press('Control+l');
  await chips().getByText('블록 2개 · 글.md').waitFor();
  expect(await picked().count()).toBe(0);
  expect(await chips().count()).toBe(2);
  for (let left = 2; left > 0; left -= 1) await chips().first().getByRole('button', { name: /빼기$/ }).click();
});

it('다른 문서로 가면 그 문서에서 고른 것을 보인다', async () => {
  await marquee('다 문단', '다 문단');
  await picked().waitFor();
  await app.page.getByRole('treeitem', { name: /딴글/ }).click();
  await text('딴 문단').waitFor();
  await until(async () => expect(await chips().count()).toBe(0));
});

it('아웃라인에서 여러 불릿을 고르면 대화에 잡히고, 채팅을 눌러도 풀리지 않는다', async () => {
  await app.page.getByRole('treeitem', { name: '목록.outline' }).click();
  const firstText = app.page.locator('.dd-outline-row:visible').getByText('안건 하나', { exact: true }).first();
  const secondText = app.page.locator('.dd-outline-row:visible').getByText('안건 둘', { exact: true }).first();
  await Promise.all([firstText.waitFor(), secondText.waitFor()]);
  const tree = app.page.locator('.dd-outline-tree:visible').first();
  const [treeBox, b1, b2] = [
    (await tree.boundingBox())!,
    (await firstText.boundingBox())!,
    (await secondText.boundingBox())!,
  ];
  await app.page.mouse.move(treeBox.x + 12, b1.y + 4);
  await app.page.mouse.down();
  await app.page.mouse.move(b2.x + 80, b2.y + b2.height - 2, { steps: 8 });
  await app.page.mouse.up();

  await picked().getByText('블록 2개 · 목록.outline').waitFor();
  await picked().getByRole('button', { name: '안건 하나 안건 둘', exact: true }).waitFor();
  await input().click();
  await input().fill('이 두 불릿 정리해 줘');
  expect(await picked().count()).toBe(1);
  expect(await app.page.locator('.dd-outline-row[data-selected]').count()).toBe(2);

  await picked().getByRole('button', { name: /붙여 두기$/ }).click();
  await until(async () => expect(await app.page.locator('.dd-outline-row[data-selected]').count()).toBe(0));
  await chips().getByText('블록 2개 · 목록.outline').waitFor();
  await chips().getByRole('button', { name: /빼기$/ }).click();
  await until(async () => expect(await chips().count()).toBe(0));
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
