import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { askedWorks, callHost, launchApp, until, type RunningApp } from './app';

// 댓글. 흉내 모델은 물음에 적힌 `!답 …`을 그대로 답한다
let app: RunningApp;
const ANSWER = JSON.stringify({ text: '조사에 나옵니다', draft: '고객은 두 배로 늘었다.', evidence: [{ material: 1, quote: '고객은 작년보다 두 배 많다' }, { material: 1, quote: '지어낸 말' }] })
  // 흉내 답이 적힌 파일도 자료로 찾힌다. 글자를 숨겨야 답 속의 말이 자료에 있는 말로 여겨지지 않는다
  .replace(/지어낸 말/g, (words) => words.replace(/[가-힣]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`));
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 글\n\n고객은 늘었다.\n\n시장은 좁다.\n', '조사.md': '# 조사\n\n고객은 작년보다 두 배 많다. 통계로도 늘었다.\n', '흉내.md': `고객\n\n!답 ${ANSWER}\n`, '메모거리.md': '!답 재료로 쓴 문단이다.\n' }, { plan: null, args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-comments.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});

const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const picked = () => app.page.getByRole('toolbar', { name: '고른 글' });
const upgrade = () => app.page.locator('.app-upgrade');
const pin = (name: RegExp) => app.page.locator('.app-comment-pin').and(app.page.getByRole('button', { name }));
const popup = (name: string) => app.page.getByRole('dialog', { name, exact: true });
const saved = () => readFileSync(join(app.vault, '글.md'), 'utf8');
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const openText = async () => {
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await editor().waitFor();
};
const pick = (text: string) => editor().getByText(text).click({ clickCount: 3 });

it('무료: 댓글은 안내만 한다. 본체도 막는다', async () => {
  await signIn('무료');
  await openText();
  await pick('고객은 늘었다.');
  await picked().getByRole('button', { name: /댓글/ }).click();
  await upgrade().getByText('「베이직」부터').waitFor();
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await upgrade().waitFor({ state: 'detached' });
  const thread = { threadId: 't', uri: '글.md', createdAt: 1, updatedAt: 1, comments: [{ commentId: 'c', author: { kind: 'person', name: '나' }, text: '안녕', createdAt: 1 }] };
  await expect(callHost(app.page, 'workbench.comments.save', { threads: [thread] })).rejects.toThrow(/베이직부터/);
});

it('베이직: 댓글에서 매니저를 부르면 하는 일이 보이고, 진짜 근거만 붙는다', async () => {
  await signIn('베이직');
  await openText();
  await pick('고객은 늘었다.');
  await picked().getByRole('button', { name: '댓글' }).click();
  const box = popup('새 댓글').getByRole('textbox');
  await box.pressSequentially('@리서');
  await popup('새 댓글').getByRole('option', { name: /리서치 매니저/ }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/comments-mention.png' });
  await app.page.keyboard.press('Enter');
  await box.pressSequentially('고객 통계에 근거가 있나요?');
  await app.page.keyboard.press('Enter');
  const thread = popup('댓글');
  await thread.getByText('조사에 나옵니다').waitFor();
  await thread.getByText('자료에 없는 글을 근거로 든 1개는 뺐습니다').waitFor();
  expect(await thread.getByRole('article').count()).toBe(1);
  await thread.getByRole('button', { name: '세부 정보' }).click();
  await thread.getByText('고객은 작년보다 두 배 많다').waitFor();
  await app.page.screenshot({ path: 'out/e2e/comments-answer.png' });
  await thread.getByRole('button', { name: '서재에' }).click();
  await app.page.getByText('서재에 담았습니다').waitFor();
  const { records } = (await callHost(app.page, 'workbench.library.list', {})) as { records: { uri: string }[] };
  expect(records.filter(({ uri }) => uri === '글.md')).toHaveLength(1);
  await until(async () => expect((await askedWorks(app.page, '댓글')).at(-1)?.status).toBe('done'));
});

it('초안을 채택하면 본문이 바뀌고, 되돌리면 처음 글이 된다', async () => {
  await popup('댓글').getByRole('button', { name: '초안 채택' }).click();
  await until(() => expect(saved()).toBe('# 글\n\n고객은 두 배로 늘었다.\n\n시장은 좁다.\n'));
  await popup('댓글').getByRole('button', { name: /채택됨/ }).click();
  await until(() => expect(saved()).toBe('# 글\n\n고객은 늘었다.\n\n시장은 좁다.\n'));
});

it('글을 고쳐도 핀이 따라가고, 껐다 켜도 남는다', async () => {
  await app.page.keyboard.press('Escape');
  await popup('댓글').waitFor({ state: 'detached' });
  await editor().getByText('고객은 늘었다.').click();
  await app.page.keyboard.press('End');
  for (let step = 0; step < 3; step += 1) await app.page.keyboard.press('ArrowLeft');
  await app.page.keyboard.type('많이 ');
  await until(() => expect(saved()).not.toContain('고객은 늘었다.'));
  await pin(/근거가 있나요/).waitFor();
  await app.page.waitForTimeout(1200);
  await app.restart();
  await openText();
  await pin(/근거가 있나요/).click();
  await popup('댓글').getByText('조사에 나옵니다').waitFor();
});

it('오른쪽 칸에서 모아 보고, 크게 보고, 마무리한다', async () => {
  await popup('댓글').getByRole('button', { name: '오른쪽 칸에서 크게 보기' }).click();
  const pane = app.page.locator('.app-comments');
  await pane.getByRole('button', { name: '← 모두 보기' }).click();
  await pane.getByRole('tab', { name: /이 문서/ }).click();
  await pane.getByRole('searchbox').fill('조사');
  expect(await pane.getByRole('listitem').count()).toBe(1);
  await app.page.screenshot({ path: 'out/e2e/comments-pane.png' });
  await pane.getByRole('searchbox').fill('없는 말');
  await pane.getByText('맞는 댓글이 없습니다').waitFor();
  await pane.getByRole('searchbox').fill('');
  await pane.getByRole('button', { name: '마무리' }).click();
  await pin(/근거가 있나요/).waitFor({ state: 'detached' });
  await pane.getByRole('button', { name: '거르고 차례 바꾸기' }).click();
  await app.page.getByRole('menuitem', { name: '마무리한 것도 보기' }).click();
  await pane.getByRole('button', { name: '다시 열기' }).click();
  await pin(/근거가 있나요/).waitFor();
});

it('@이어쓰기는 적은 말과 붙인 자료로 본문에 회색 제안을 띄운다', async () => {
  await pick('시장은 좁다.');
  await picked().getByRole('button', { name: '댓글' }).click();
  const box = popup('새 댓글').getByRole('textbox');
  await box.pressSequentially('시장 크기 @메모거');
  await popup('새 댓글').getByRole('option', { name: /메모거리\.md/ }).click();
  await popup('새 댓글').getByRole('list', { name: '붙인 자료' }).getByText('메모거리.md').waitFor();
  await box.pressSequentially('@이어');
  await popup('새 댓글').getByRole('option', { name: /이어쓰기/ }).click();
  const ghost = app.page.locator('.dd-inline-suggestion');
  await until(async () => expect(await ghost.innerText()).toContain('재료로 쓴 문단이다.'));
  await app.page.getByRole('group', { name: '이어 쓰기 제안' }).getByRole('button', { name: '수락' }).click();
  await until(() => expect(saved()).toContain('시장은 좁다. 재료로 쓴 문단이다.'));
});

it('요금제가 내려가도 있던 댓글은 읽고 마무리할 수 있고, 새 답은 막힌다', async () => {
  await signIn('무료');
  await openText();
  await pin(/근거가 있나요/).click();
  await popup('댓글').getByText('조사에 나옵니다').waitFor();
  await popup('댓글').getByRole('textbox').fill('하나 더');
  await app.page.keyboard.press('Enter');
  await app.page.getByText(/베이직부터 됩니다/).first().waitFor();
  expect(await popup('댓글').getByRole('listitem').count()).toBe(2);
  await popup('댓글').getByRole('button', { name: '마무리' }).click();
  await pin(/근거가 있나요/).waitFor({ state: 'detached' });
  expect(app.errors).toEqual([]);
});
