import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 문서의 자리에서 시킨 일은 그 자리에 붙은 세션이 된다. 모델만 흉내 낸다
const answer = (text: string) => `!답 {"text":"${text}","changes":[{"what":"수를 밝힘","why":"더 또렷함"}]}`;
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp(
    {
      '빠름.md': `${answer('고객은 두 배로 늘었다.')}\n\n고객은 늘었다.\n\n비용은 그대로다.\n`,
      '느림.md': `!늦게 60000\n\n${answer('안 됩니다')}\n\n매출은 줄었다.\n`,
      '긴글.md': `${answer('바꾼 문장이다.')}\n\n글 칸의 오른쪽 끝까지 채우는 긴 문단이다. 이 한 줄은 거의 끝까지 채운다.\n\n짧은 문장이다.\n`,
      '제안.md': '!답 그래서 비용을 줄였다.\n\n시장은\n',
    },
    { args: ['--agent-provider=scripted', '--telemetry'] },
  );
  await app.page.getByRole('treeitem', { name: /^빠름/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-anchored.png' }), console.error(app.errors.join('\n').slice(0, 3000)))));

const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const edit = () => app.page.getByRole('dialog', { name: 'AI 편집' });
const mark = (title: string) => app.page.getByRole('button', { name: `시킨 일: ${title}` });
const chat = () => app.page.locator('.app-chat');
const tab = (title: string) => chat().getByTestId('composer-tab').filter({ hasText: title });
const mainTab = () => chat().getByTestId('composer-tab-main').getByRole('button');
const input = () => chat().locator('textarea.agent-input');
const shot = (name: string) => app.page.screenshot({ path: `out/e2e/anchored-${name}.png` });
const open = async (name: string) => {
  await app.page.getByRole('treeitem', { name: new RegExp(`^${name}`) }).click();
  await app.page.getByRole('tab', { name: new RegExp(name), selected: true }).first().waitFor();
  await editor().waitFor();
};
const askEdit = async (text: string, instruction: string) => {
  await editor().getByText(text, { exact: true }).click({ clickCount: 3 });
  await app.page.getByRole('toolbar', { name: '고른 글' }).getByRole('button', { name: 'AI 편집' }).click();
  await edit().getByRole('textbox').fill(instruction);
  await edit().getByRole('button', { name: '실행', exact: true }).click();
};
const send = async (text: string) => {
  await input().fill(text);
  await input().press('Enter');
};

it('시키면 그 자리에 표시가 남고, 대화 칸은 저절로 열리지 않는다', async () => {
  await open('빠름');
  await askEdit('고객은 늘었다.', '수를 넣어 줘');
  await editor().getByText('고객은 두 배로 늘었다.', { exact: true }).waitFor();
  await mark('수를 넣어 줘').getByLabel('끝남').waitFor();
  expect(await chat().isVisible()).toBe(false);
  await shot('marked');
});

it('넣은 것을 빼고 다시 넣어도 표시는 하나이고 자리를 따라간다', async () => {
  await edit().getByRole('button', { name: '실행 취소' }).click();
  await editor().getByText('고객은 늘었다.', { exact: true }).waitFor();
  await mark('수를 넣어 줘').waitFor();
  await edit().getByRole('button', { name: '취소', exact: true }).click();
  await editor().getByText('고객은 늘었다.', { exact: true }).click();
  await app.page.keyboard.press('Home');
  await app.page.keyboard.type('올해 ');
  await editor().getByText('올해 고객은 늘었다.', { exact: true }).waitFor();
  await mark('수를 넣어 줘').waitFor();
  expect(await app.page.locator('.app-session-mark').count()).toBe(1);
});

it('표시를 누르면 그 세션이 탭으로 열리고 시킨 말·고른 글·답·한 결과가 보인다', async () => {
  await mark('수를 넣어 줘').click();
  await tab('수를 넣어 줘').waitFor();
  const thread = chat().locator('.app-chat-main');
  await thread.locator('.agent-quote').getByText('고객은 늘었다.').waitFor();
  await thread.getByText('고객은 두 배로 늘었다.').first().waitFor();
  await thread.getByText('넣었다가 되돌림').waitFor();
  await chat().getByTestId('composer-anchor-bar').getByText('AI 편집 · 빠름 「고객은 늘었다.」').waitFor();
  await shot('tab');
});

it('같은 세션에서 이어 시키면 그 자리가 함께 가고, 고친 곳은 승인 대기가 된다', async () => {
  await send(
    [
      'document.find {"uri":"빠름.md","find":{"text":"고객은 늘었다","replacement":"고객은 크게 늘었다","matchCase":false,"wholeWord":false,"regex":false}}',
      'document.applyBlocks {"uri":"빠름.md","snapshotId":"${1.snapshotId}","batchId":"b1","reason":"수를 밝힘","operations":[{"op":"replaceText","nodeId":"${1.hits.0.target.anchor.nodeId}","find":"${1.hits.0.text}","replace":"${1.hits.0.replacement}"}]}',
    ].join('\n'),
  );
  await chat().getByText('승인 대기 1').waitFor();
  await mark('수를 넣어 줘').getByLabel('검토 필요').waitFor();
  await shot('review');
  // 자리 밖은 고치지 못한다
  await send('document.find {"uri":"빠름.md","find":{"text":"그대로다","replacement":"줄었다","matchCase":false,"wholeWord":false,"regex":false}}\ndocument.applyBlocks {"uri":"빠름.md","snapshotId":"${1.snapshotId}","batchId":"b2","reason":"밖","operations":[{"op":"replaceText","nodeId":"${1.hits.0.target.anchor.nodeId}","find":"${1.hits.0.text}","replace":"${1.hits.0.replacement}"}]}');
  await chat().getByText(/고칠 곳으로 고르지 않은 자리입니다/).first().waitFor();
});

it('메인 탭과 직전 탭을 오가고, 탭을 닫아도 표시는 남는다', async () => {
  await mainTab().click();
  await until(async () => expect(await mainTab().getAttribute('aria-pressed')).toBe('true'));
  await app.page.keyboard.press('Alt+[');
  await until(async () => expect(await tab('수를 넣어 줘').getByRole('button').first().getAttribute('aria-pressed')).toBe('true'));
  await tab('수를 넣어 줘').getByRole('button', { name: /탭 닫기/ }).click();
  await tab('수를 넣어 줘').waitFor({ state: 'detached' });
  await mark('수를 넣어 줘').click();
  await tab('수를 넣어 줘').waitFor();
});

it('껐다 켜도 표시와 탭이 그대로다', async () => {
  await app.restart();
  await app.page.getByRole('treeitem', { name: /^빠름/ }).waitFor();
  await tab('수를 넣어 줘').waitFor();
  await open('빠름');
  await mark('수를 넣어 줘').getByLabel('검토 필요').waitFor();
  await chat().getByText('넣었다가 되돌림').waitFor();
  await shot('restarted');
});

it('남은 승인 대기가 있으면 완료하기 전에 묻고, Esc면 그대로 둔다', async () => {
  const ask = () => app.page.getByRole('alertdialog', { name: /^검토하지 않은 변경안/ });
  const complete = () => chat().getByTestId('composer-session-complete').click();
  await complete();
  await ask().getByText('변경안 1건').waitFor();
  await shot('confirm');
  await app.page.keyboard.press('Escape');
  await ask().waitFor({ state: 'detached' });
  await mark('수를 넣어 줘').waitFor();
  await complete();
  await ask().getByRole('button', { name: '변경안 버리고 완료' }).click();
  await mark('수를 넣어 줘').waitFor({ state: 'detached' });
  await editor().getByText('올해 고객은 늘었다.', { exact: true }).waitFor();
  await until(async () => expect(await chat().getByTestId('composer-tab').count()).toBe(0));
});

it('도는 동안 창을 새로 읽으면 끊긴 것으로 남고, 사람이 멈춘 것은 바로 접힌다', async () => {
  await open('느림');
  await askEdit('매출은 줄었다.', '끊길 일');
  await mark('끊길 일').getByLabel('실행 중').waitFor();
  await shot('running');
  await app.page.reload();
  await app.page.getByRole('treeitem', { name: /^느림/ }).waitFor();
  await open('느림');
  await mark('끊길 일').getByLabel('중단됨').waitFor();
  await askEdit('매출은 줄었다.', '멈출 일');
  await mark('멈출 일').waitFor();
  await edit().getByRole('button', { name: '닫기', exact: true }).click();
  await mark('멈출 일').waitFor({ state: 'detached' });
  expect(await mark('끊길 일').count()).toBe(1);
});

it('이어 쓰기도 세션이 되고, 받아 넣으면 그렇게 남는다', async () => {
  await open('제안');
  await editor().getByText('시장은', { exact: true }).click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.press('Alt+Shift+\\');
  await app.page.locator('.dd-inline-suggestion').waitFor();
  await app.page.keyboard.press('Tab');
  await mark('이어 쓸 글 제안').click();
  await chat().getByText('문서에 바로 넣음').waitFor();
  await chat().getByTestId('composer-anchor-bar').getByText('「그래서 비용을 줄였다.」').waitFor();
  await shot('continued');
  expect(app.errors.filter((error) => !/ERR_ABORTED/.test(error))).toEqual([]);
});

it('승인하면 결과가 그 답에 남고, 줄이 길면 점만 보이고, 파일 이름을 바꿔도 따라가며, 한꺼번에 완료한다', async () => {
  await open('긴글');
  await askEdit('짧은 문장이다.', '짧은 곳');
  await edit().getByRole('button', { name: '완료', exact: true }).click();
  // 고른 글의 도구가 앞 문단을 덮고 있다
  await editor().press('ArrowRight');
  await editor().getByText(/^글 칸의/).click({ clickCount: 3 });
  await app.page.getByRole('toolbar', { name: '고른 글' }).getByRole('button', { name: 'AI 편집' }).click();
  await edit().getByRole('textbox').fill('긴 곳');
  await edit().getByRole('button', { name: '실행', exact: true }).click();
  await edit().getByRole('button', { name: '실행 취소' }).click();
  await edit().getByRole('button', { name: '취소', exact: true }).click();
  await until(async () => expect(await app.page.locator('.app-session-mark[data-small]').count()).toBe(1));
  await shot('long');
  await mark('짧은 곳').click();
  await send('document.find {"uri":"긴글.md","find":{"text":"바꾼 문장","replacement":"고친 문장","matchCase":false,"wholeWord":false,"regex":false}}\ndocument.applyBlocks {"uri":"긴글.md","snapshotId":"${1.snapshotId}","batchId":"b3","reason":"말","operations":[{"op":"replaceText","nodeId":"${1.hits.1.target.anchor.nodeId}","find":"${1.hits.1.text}","replace":"${1.hits.1.replacement}"}]}');
  await chat().getByText('승인 대기 1').waitFor();
  // 이름표가 그 줄의 승인 단추를 덮으면 눌리지 않는다
  await shot('beside-review');
  await app.page.locator('.app-hunk').getByRole('button', { name: '승인', exact: true }).click();
  await chat().getByText('승인 1', { exact: true }).waitFor();
  await mark('짧은 곳').getByLabel('끝남').waitFor();
  await app.page.getByRole('treeitem', { name: /^긴글/ }).click();
  // 파일 목록을 누른 뒤에 대화 입력칸이 초점을 도로 가져가면 안 된다
  await app.page.waitForTimeout(500);
  expect(await app.page.evaluate(() => document.activeElement?.closest('.app-explorer') !== null)).toBe(true);
  await app.page.keyboard.press('F2');
  await app.page.locator('.app-explorer input').fill('새이름.md');
  await app.page.locator('.app-explorer input').press('Enter');
  await app.page.getByRole('treeitem', { name: /^새이름/ }).waitFor();
  await until(async () => expect(await app.page.locator('.app-session-mark').count()).toBe(2));
  await shot('renamed');
  await app.page.keyboard.press('Escape');
  await app.page.getByRole('button', { name: '더 보기', exact: true }).first().click();
  await app.page.getByRole('menuitem', { name: '이 문서의 AI 표시 모두 완료' }).click();
  await until(async () => expect(await app.page.locator('.app-session-mark').count()).toBe(0));
  expect(app.errors.filter((error) => !/ERR_ABORTED/.test(error))).toEqual([]);
});

it('이 모든 일이 재어졌고, 시킨 말과 문서의 글은 거기에 없다', async () => {
  await app.electron.close();
  const folder = join(dirname(app.vault), 'data', 'telemetry');
  const read = (part: string) => (existsSync(join(folder, part, 'records.jsonl')) ? readFileSync(join(folder, part, 'records.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { name: string; attributes: Record<string, unknown> }) : []);
  const find = (part: string, name: string) => read(part).filter((record) => record.name === name);
  expect(find('agent', 'agent.ask')[0]).toMatchObject({ attributes: { feature: expect.any(String), backend: expect.any(String), model_ms: expect.any(Number) } });
  expect(find('agent', 'agent.run')[0]).toMatchObject({ attributes: { session: expect.any(String) } });
  expect(find('tasks', 'tasks.job').some(({ attributes }) => typeof attributes['session'] === 'string')).toBe(true);
  for (const [part, name] of [['features', 'features.sessions.marks'], ['features', 'features.sessions.follow'], ['features', 'features.review.compare'], ['tasks', 'tasks.open'], ['tasks', 'tasks.tidy']] as const) expect(find(part, name).length, name).toBeGreaterThan(0);
  expect(read('other')).toEqual([]);
  const text = readdirSync(folder).map((part) => (existsSync(join(folder, part, 'records.jsonl')) ? readFileSync(join(folder, part, 'records.jsonl'), 'utf8') : '')).join();
  for (const secret of ['고객은', '늘었다', '수를 넣어', '짧은 곳', '새이름', '긴글']) expect(text).not.toContain(secret);
});
