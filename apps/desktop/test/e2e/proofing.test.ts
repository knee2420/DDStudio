import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { askedWorks, callHost, launchApp, until, type RunningApp } from './app';

// 문서 검토: 갈래마다 찾고, 문서에 짚고, 받거나 넘긴다
let app: RunningApp;
const finding = (n: number, quote: string, problem: string, fix: string | null) => JSON.stringify({ n, quote, problem, fix });
// 흉내 모델은 물음에 적힌 답을 돌려준다. 물음에 문서의 글이 들어가므로 문서에 적어 둔다
const ANSWER = [finding(2, '많아다', '지난 일을 적는 꼴이 틀렸습니다', '많았다'), finding(3, '반드시 성공한다', '근거 없이 단정합니다', null), finding(3, '없는 말', '지어낸 인용', 'x')].join('\\n');
beforeAll(async () => {
  app = await launchApp({ '글.md': `# 글\n\n학생은 많아다.\n\n이 방법은 반드시 성공한다.\n\n!답 ${ANSWER}\n` }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-proof.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});
const saved = () => readFileSync(join(app.vault, '글.md'), 'utf8');
const upgrade = () => app.page.locator('.app-upgrade');
const check = (name: string) => app.page.locator('.app-proofing').getByRole('region', { name });
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.locator('.app-block-editor [contenteditable="true"]:visible').first().waitFor();
};
const openProof = async () => {
  await app.page.getByRole('button', { name: '더 보기', exact: true }).first().click();
  await app.page.getByRole('menuitem', { name: '문서 검토' }).click();
};
const highlighted = (name: string) => app.page.evaluate(`[...(CSS.highlights.get('${name}') ?? [])].map(String)`);

it('무료: 메뉴는 안내만 하고, 칸은 잠기고, 본체도 막는다', async () => {
  await signIn('무료');
  await openProof();
  await upgrade().getByText('「베이직」부터').waitFor();
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await app.page.getByRole('button', { name: /오른쪽 칸/ }).click();
  await app.page.getByRole('tab', { name: '검토' }).click();
  await app.page.getByText('베이직부터 됩니다').first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/proof-free.png' });
  await expect(callHost(app.page, 'workbench.quickAsk.ask', { feature: 'ai.review', instruction: '', prompt: '글' })).rejects.toThrow(/베이직부터/);
  await expect(callHost(app.page, 'workbench.checks.save', { records: [{ runId: 'r', uri: '글.md', check: 'c', findings: [], seen: [], ranAt: 1 }] })).rejects.toThrow(/베이직부터/);
});

it('베이직: 한 갈래를 돌리면 찾은 것이 나오고 문서에 밑줄이 그어진다', async () => {
  await signIn('베이직');
  await openProof();
  await check('맞춤법과 문장').getByRole('button', { name: '검토하기' }).click();
  await check('맞춤법과 문장').getByText('지난 일을 적는 꼴이 틀렸습니다').waitFor();
  expect(await check('맞춤법과 문장').locator('.app-finding').count()).toBe(2);
  await until(async () => expect(await highlighted('app-proof')).toEqual(['많아다', '반드시 성공한다']));
  await app.page.screenshot({ path: 'out/e2e/proof-basic.png' });
  await until(async () => expect(await askedWorks(app.page, 'AI 검토')).toEqual([{ title: '맞춤법과 문장', status: 'done' }]));
});

it('카드를 누르면 그 자리로 가고, 문서의 밑줄을 누르면 그 카드가 짚인다', async () => {
  const cards = check('맞춤법과 문장').locator('.app-finding');
  await cards.nth(1).getByRole('button', { name: /반드시/ }).click();
  await until(async () => expect(await highlighted('app-proof-active')).toEqual(['반드시 성공한다']));
  const box = (await app.page.evaluate(`(() => { const { left, top, width, height } = [...CSS.highlights.get('app-proof')][0].getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 }; })()`)) as { x: number; y: number };
  await app.page.mouse.click(box.x, box.y);
  await until(async () => expect(await cards.nth(0).getAttribute('aria-current')).toBe('true'));
});

it('받으면 글이 고쳐지고, 넘기면 접히고, 바뀐 곳만 다시 본다', async () => {
  const section = check('맞춤법과 문장');
  await section.locator('.app-finding').nth(0).getByRole('button', { name: '받기' }).click();
  await until(() => expect(saved()).toContain('학생은 많았다.'));
  await section.locator('.app-finding').getByRole('button', { name: '넘기기' }).click();
  await section.getByText('넘긴 것 1').waitFor();
  expect(await section.locator('.app-finding').count()).toBe(0);
  await section.getByRole('button', { name: '바뀐 1곳만' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/proof-done.png' });
});

it('껐다 켜도 남고, 찾은 곳을 대화로 이어 간다', async () => {
  await app.restart();
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await app.page.locator('.app-block-editor [contenteditable="true"]:visible').first().waitFor();
  await openProof();
  const section = check('맞춤법과 문장');
  await section.getByText('넘긴 것 1').click();
  await section.getByRole('button', { name: '다시 보기' }).click();
  await section.locator('.app-finding').getByRole('button', { name: '대화로' }).click();
  await app.page.locator('.app-chat').getByText('반드시 성공한다').first().waitFor();
  expect(app.errors).toEqual([]);
});
