import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEmptyOutline, parseOutlineToNodes, serializeOutline } from 'editor-outline';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

let app: RunningApp;
const other = mkdtempSync(join(tmpdir(), 'dd-other-'));
beforeAll(async () => {
  mkdirSync(join(other, '둘째 폴더'));
  writeFileSync(join(other, '둘째 폴더', '다른 문서.md'), '# 다른 문서\n');
  app = await launchApp({ '보고.md': '# 보고\n\n고객은 늘었다.\n', '메모.md': '# 메모\n\n짧은 글.\n', '일.outline': serializeOutline({ ...createEmptyOutline('일'), rootNodes: parseOutlineToNodes('- 첫 일\n- 둘째 일') }) }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
});
afterAll(async () => {
  await app?.close();
  rmSync(other, { recursive: true, force: true });
});
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-context.png' }))));

const chat = () => app.page.locator('.app-chat');
const input = () => chat().locator('textarea.agent-input');
const composerChips = () => chat().locator('.agent-composer').getByRole('list', { name: '붙인 것' });
const replies = () => chat().locator('.agent-message[data-role="assistant"]');
const send = async (...lines: string[]) => {
  await input().fill(lines.join('\n'));
  await input().press('Enter');
};
const disk = (uri: string) => readFileSync(join(app.vault, uri), 'utf8');

it('파일 목록에서 끌어다 놓으면 조각이 된다', async () => {
  await app.page.getByRole('treeitem', { name: /메모/ }).dragTo(input());
  await composerChips().getByText('메모.md').waitFor();
  await composerChips().getByRole('button', { name: '메모.md 빼기' }).click();
  await composerChips().waitFor({ state: 'detached' });
});

it('컴퓨터의 파일을 붙이면 폴더 밖 자료로 들어온다', async () => {
  await chat().locator('.agent-composer input[type="file"]').setInputFiles({ name: '밖의 글.txt', mimeType: 'text/plain', buffer: Buffer.from('밖에서 온 글\n') });
  await composerChips().getByText('밖의 글.txt').waitFor();
  await app.page.getByRole('tab', { name: '자료' }).click();
  await app.page.locator('.app-source-list').getByText('밖의 글.txt').waitFor();
  await app.page.getByRole('tab', { name: /AI 채팅/ }).click();
  await composerChips().getByRole('button', { name: '밖의 글.txt 빼기' }).click();
});

it('고른 글을 붙이면 그 자리만 간다', async () => {
  await app.page.getByRole('treeitem', { name: /보고/ }).click();
  await app.page.locator('.app-document').getByText('고객은 늘었다').click({ clickCount: 3 });
  await app.page.keyboard.press('Control+Shift+L');
  await composerChips().getByText('고객은 늘었다.').waitFor();
  await send('붙인 것을 봄');
  await replies().getByText('붙인 것을 봄').waitFor();
  await chat().locator('.agent-message[data-role="user"]').getByText('고객은 늘었다.').waitFor();
  await composerChips().waitFor({ state: 'detached' });
});

it('시킨 말로 문서를 고치고 승인하면 파일에 들어가고, 이력에는 아무것도 남지 않는다', async () => {
  await send('document.find {"uri":"보고.md","find":{"text":"고객","replacement":"사용자","matchCase":false,"wholeWord":false,"regex":false}}', 'document.applyBlocks {"uri":"보고.md","snapshotId":"${1.snapshotId}","batchId":"b1","reason":"말을 맞춤","operations":[{"op":"replaceText","nodeId":"${1.hits.0.target.anchor.nodeId}","find":"${1.hits.0.text}","replace":"${1.hits.0.replacement}"}]}');
  await replies().getByText('1곳 바꿈 · 승인 대기').waitFor();
  expect(disk('보고.md')).toContain('고객은');
  await app.page.getByRole('toolbar', { name: '에이전트가 고친 곳' }).getByRole('button', { name: '모두 승인' }).click();
  await until(() => expect(disk('보고.md')).toContain('사용자는 늘었다'));
  await app.page.getByRole('tab', { name: '이력' }).click();
  await app.page.getByText('아직 남긴 버전이 없습니다').waitFor();
  await app.page.getByRole('tab', { name: /AI 채팅/ }).click();
});

it('권한을 「읽기만」으로 고르면 본체가 막고, 고른 것은 남는다', async () => {
  await chat().getByRole('button', { name: /고칠 권한/ }).click();
  await app.page.getByRole('menuitem', { name: /읽기만/ }).click();
  await send('document.inspectBlocks {"uri":"메모.md"}', 'document.applyBlocks {"uri":"메모.md","snapshotId":"${1.content.snapshotId}","batchId":"b2","reason":"덧붙임","operations":[{"op":"insert","after":"${1.content.blocks.1.nodeId}","content":"덧붙임"}]}');
  await replies().last().getByText(/읽기만 허락받았습니다/).first().waitFor();
  expect(disk('메모.md')).toBe('# 메모\n\n짧은 글.\n');
  await chat().getByRole('button', { name: '고칠 권한: 읽기만' }).click();
  await app.page.getByRole('menuitem', { name: /승인받고 고치기/ }).click();
});

it('따라가기를 켜면 에이전트가 보는 문서로 가고, 사람이 문서를 만지면 꺼진다', async () => {
  await send('!wait 700', 'document.read {"uri":"메모.md"}', '!wait 2500', '끝');
  const follow = chat().getByRole('button', { name: '따라가기' });
  await follow.click();
  await app.page.locator('.app-document').getByText('짧은 글.').waitFor();
  expect(await follow.getAttribute('aria-pressed')).toBe('true');
  await app.page.locator('.app-document').getByText('짧은 글.').click();
  await until(async () => expect(await follow.getAttribute('aria-pressed')).toBe('false'));
  await replies().last().getByText('끝').waitFor();
});

it('아웃라인을 고치면 저절로 저장된다', async () => {
  await app.page.getByRole('treeitem', { name: /일\.outline/ }).click();
  await app.page.getByText('둘째 일').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 더');
  await until(() => expect(disk('일.outline')).toContain('둘째 일 더'));
});

const openFolder = async () => {
  await app.page.locator('.app-profile-name').click();
  await app.page.getByRole('menuitem', { name: /작업 폴더 열기/ }).click();
};
it('다른 폴더로 가면 대화도 그 폴더의 것이고, 돌아오면 그대로다', async () => {
  await app.electron.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog;
  }, join(other, '둘째 폴더'));
  await openFolder();
  await app.page.getByRole('treeitem', { name: /다른 문서/ }).waitFor();
  if (!(await chat().isVisible())) await app.page.getByRole('button', { name: 'AI 채팅' }).click();
  await chat().getByText('문서와 볼트 자료를 바탕으로 질문해 보세요').waitFor();
  await send('둘째 폴더의 말');
  await replies().getByText('둘째 폴더의 말').waitFor();
  const { conversations } = (await callHost(app.page, 'workbench.conversation.list', {})) as { conversations: { title: string }[] };
  expect(conversations.map(({ title }) => title)).toEqual(['둘째 폴더의 말']);
  await app.electron.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (() => Promise.resolve({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog;
  }, app.vault);
  await openFolder();
  await app.page.getByRole('treeitem', { name: /보고/ }).waitFor();
  await replies().getByText('붙인 것을 봄').waitFor();
});

it('화면에서 난 오류가 없다', () => {
  expect(app.errors).toEqual([]);
});
