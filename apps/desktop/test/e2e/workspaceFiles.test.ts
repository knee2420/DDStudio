import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 에이전트가 옮기고 버려도 탭, 승인 대기, 버전이 사람이 할 때처럼 따라간다
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '보고.md': '# 보고\n\n고객은 늘었다.\n', '대기.md': '# 대기\n\n원래 글.\n', '이음.md': '[[보고]]를 본다\n', '버릴.md': '버릴 글\n', '함께.md': '함께 버릴 글\n', '고칠.md': '옛 글\n', '그림글.md': '# 그림글\n\n본문.\n' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('button', { name: 'AI 채팅' }).click();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-workspaceFiles.png' }))));

const chat = () => app.page.locator('.app-chat');
const send = async (...lines: string[]) => {
  await app.page.getByRole('tab', { name: /AI 채팅/ }).click();
  await chat().locator('textarea.agent-input').fill(lines.join('\n'));
  await chat().locator('textarea.agent-input').press('Enter');
};
const said = (text: string) => chat().locator('.agent-message[data-role="assistant"]').last().getByText(text).waitFor();
const openFile = (name: string) => app.page.getByRole('tree', { name: '파일' }).getByRole('treeitem', { name: new RegExp(`^${name}`) }).click();
const tab = (name: string) => app.page.getByRole('tab', { name: new RegExp(`^${name}`) });
const editor = () => app.page.locator('.app-document:visible .bn-editor').first();
const disk = (path: string) => readFileSync(join(app.vault, path), 'utf8');

it('옮기면 열린 탭, 승인 대기, 문서 버전, 링크가 새 이름을 따라간다', async () => {
  await openFile('보고');
  await editor().getByText('고객은 늘었다.').click();
  await app.page.keyboard.press('Control+s');
  await app.page.getByText('버전을 저장했습니다 · 버전 1').first().waitFor();
  await openFile('대기');
  await send(
    'document.inspectBlocks {"uri":"대기.md"}',
    'document.applyBlocks {"uri":"대기.md","snapshotId":"${1.content.snapshotId}","batchId":"b1","reason":"시험","operations":[{"op":"insert","after":"${1.content.blocks.0.nodeId}","content":"에이전트가 넣은 글"}]}',
    '고침 끝',
  );
  await said('고침 끝');

  await send('workspace.move {"moves":[{"from":"보고.md","to":"새보고.md"},{"from":"대기.md","to":"새대기.md"}]}', '옮김 끝');
  await said('옮김 끝');
  await tab('새보고.md').waitFor();
  await tab('새대기.md').waitFor();
  expect(await tab('보고.md').count() + (await tab('대기.md').count())).toBe(0);
  expect(disk('이음.md')).toBe('[[새보고]]를 본다\n');

  await tab('새대기.md').click();
  await editor().getByText('에이전트가 넣은 글').waitFor();
  expect(await app.page.getByText('파일이 없어졌습니다').count()).toBe(0);
  await app.page.screenshot({ path: 'out/e2e/workspace-moved.png' });
  await app.page.getByRole('button', { name: '모두 승인' }).first().click();
  await until(() => expect(disk('새대기.md')).toContain('에이전트가 넣은 글'));
  expect(existsSync(join(app.vault, '대기.md'))).toBe(false);

  await tab('새보고.md').click();
  await app.page.getByRole('tab', { name: '이력', exact: true }).click();
  await app.page.getByRole('list', { name: '문서의 이력' }).locator('li').getByText(/버전 1/).first().waitFor();
});

it('삭제는 이름을 모두 보이고 승인을 기다린다. 그사이 고친 것은 남기고 까닭을 알린다', async () => {
  await openFile('버릴');
  await tab('버릴.md').waitFor();
  await send('workspace.trash {"uris":["버릴.md","함께.md"]}', 'workspace.trash {"uris":["고칠.md"]}', '버림 끝');
  await said('버림 끝');
  const there = () => ['버릴.md', '함께.md', '고칠.md'].map((name) => existsSync(join(app.vault, name)));
  expect(there()).toEqual([true, true, true]);
  await app.page.getByRole('tab', { name: /^승인/ }).click();
  const waiting = app.page.getByRole('region', { name: '파일 및 그림 변경' });
  expect(await waiting.locator('li').allTextContents()).toEqual(['버릴.md', '함께.md', '고칠.md']);
  await app.page.screenshot({ path: 'out/e2e/workspace-trash-waiting.png' });

  writeFileSync(join(app.vault, '고칠.md'), '사람이 새로 쓴 글\n');
  await waiting.getByRole('button', { name: '파일 모두 승인' }).click();
  await tab('버릴.md').waitFor({ state: 'detached' });
  await app.page.getByText(/바뀌어 버리지 않았습니다: 고칠\.md/).first().waitFor();
  expect(there()).toEqual([false, false, true]);
  await app.page.screenshot({ path: 'out/e2e/workspace-trash-failed.png' });
  await waiting.getByRole('button', { name: '파일 변경 거절 · 고칠.md' }).click();
  await waiting.waitFor({ state: 'detached' });
  expect(disk('고칠.md')).toBe('사람이 새로 쓴 글\n');
});

it('승인받는 문서의 그림은 미리 보이지만, 승인해야 작업 폴더에 생긴다. 새 문서는 묻지 않고 만든다', async () => {
  const drawn = (kind: string, name: string) => until(async () => expect(await app.page.locator(`${kind} img:visible`).evaluateAll((all, wanted) => all.some((image) => decodeURIComponent((image as HTMLImageElement).src).endsWith(wanted) && (image as HTMLImageElement).naturalWidth > 0), name)).toBe(true));
  await openFile('그림글');
  await send(
    'document.capture {"uri":"이음.md"}',
    'workspace.saveImage {"imageId":"${1.shots.0.imageId}","name":"찍은 것","documentUri":"그림글.md"}',
    'document.inspectBlocks {"uri":"그림글.md"}',
    'document.applyBlocks {"uri":"그림글.md","snapshotId":"${3.content.snapshotId}","batchId":"g1","reason":"그림","operations":[{"op":"insert","after":"${3.content.blocks.0.nodeId}","content":"${2.markdown}"}]}',
    'workspace.createDocument {"uri":"새 개요.outline","title":"새 개요"}',
    'workspace.saveImage {"imageId":"${1.shots.0.imageId}","name":"줄 그림","width":200,"documentUri":"새 개요.outline"}',
    'document.inspectBlocks {"uri":"새 개요.outline"}',
    'document.applyNodes {"uri":"새 개요.outline","snapshotId":"${7.content.snapshotId}","batchId":"g2","reason":"그림","operations":[{"op":"insert","after":"","content":"${6.outline}"}]}',
    '그림 끝',
  );
  await said('그림 끝');
  const exists = (name: string) => existsSync(join(app.vault, name));
  await openFile('그림글');
  await drawn('.app-block-editor', '찍은 것.png');
  await app.page.screenshot({ path: 'out/e2e/workspace-image-waiting.png' });
  expect([exists('찍은 것.png'), disk('그림글.md')]).toEqual([false, '# 그림글\n\n본문.\n']);

  // 거절했다가 되살려도 그림이 그대로다
  await app.page.getByRole('button', { name: '모두 거절' }).first().click();
  await until(async () => expect(await app.page.locator('.app-block-editor img:visible').count()).toBe(0));
  expect(exists('찍은 것.png')).toBe(false);
  await app.page.keyboard.press('Control+Alt+z');
  await drawn('.app-block-editor', '찍은 것.png');
  await app.page.getByRole('button', { name: '모두 승인' }).first().click();
  await until(() => expect(disk('그림글.md')).toContain('![[찍은 것.png]]'));
  expect(exists('찍은 것.png')).toBe(true);
  await drawn('.app-block-editor', '찍은 것.png');

  await openFile('새 개요');
  await drawn('.app-outline-editor', '줄 그림.png');
  await app.page.screenshot({ path: 'out/e2e/workspace-outline-waiting.png' });
  expect([exists('줄 그림.png'), disk('새 개요.outline').includes('줄 그림')]).toEqual([false, false]);
  await app.page.getByRole('button', { name: '모두 승인' }).first().click();
  await until(() => expect(disk('새 개요.outline')).toContain('줄 그림.png'));
  expect(exists('줄 그림.png')).toBe(true);
});

it('묻지 않고 만들고 옮긴 것을 「변경 사항」에서 마음에 안 드는 것만 되돌린다', async () => {
  const exists = (name: string) => existsSync(join(app.vault, name));
  const view = (name: string) => app.page.getByRole('button', { name: new RegExp(`^${name}( \\(\\d+\\))?$`) }).first().click();
  await view('변경 사항');
  await app.page.getByRole('textbox', { name: '커밋 메시지' }).fill('맡기기 전');
  await app.page.keyboard.press('Control+Enter');
  await app.page.getByText('커밋했습니다 · 맡기기 전').first().waitFor();
  await send(
    'workspace.createDocument {"uri":"남길 문서.md","title":"남길 문서"}',
    'workspace.createDocument {"uri":"버릴 문서.md","title":"버릴 문서"}',
    'workspace.copy {"from":"고칠.md","to":"사본.md"}',
    'workspace.move {"moves":[{"from":"새보고.md","to":"보관/보고서.md"}]}',
    '정리 끝',
  );
  await said('정리 끝');
  const names = ['남길 문서.md', '버릴 문서.md', '사본.md', '보관/보고서.md', '새보고.md'];
  expect(names.map(exists)).toEqual([true, true, true, true, false]);

  const row = (name: string) => app.page.locator('.app-changes').getByRole('treeitem', { name: new RegExp(`^${name}`) });
  const undo = async (name: string) => {
    await row(name).hover();
    await row(name).getByRole('button', { name: /되돌리기/ }).click();
    await app.page.getByRole('alertdialog').getByRole('button', { name: '되돌리기', exact: true }).click();
    await row(name).waitFor({ state: 'detached' });
  };
  await row('남길 문서').waitFor();
  await app.page.screenshot({ path: 'out/e2e/workspace-undo-before.png' });
  await undo('버릴 문서');
  await undo('보고서');
  expect(names.map(exists)).toEqual([true, false, true, false, true]);
  await app.page.screenshot({ path: 'out/e2e/workspace-undo-after.png' });
  // 옮기며 함께 고친 링크는 다른 문서의 변경이라 따로 되돌린다
  expect(disk('이음.md')).toBe('[[보고서]]를 본다\n');
  await undo('이음');
  expect(disk('이음.md')).toBe('[[새보고]]를 본다\n');
  await view('파일');
});

it('보조는 파일을 바꾸지 못한다', async () => {
  await send(
    'agent.spawn {"name":"보조1","brief":{"goal":"메모를 읽는다","look":[],"doneWhen":"읽으면","returns":"한 줄","known":[],"limits":{"minutes":5,"rounds":1}}}',
    '@보조1 workspace.createFolder {"path":"보조가 만든 것"}',
    '보조 끝',
  );
  await chat().getByText(/보조는 문서와 파일을 고칠 수 없습니다/).first().waitFor().catch(() => undefined);
  await until(async () => expect(await chat().getByRole('button', { name: /^(멈추기|중지|멈춤)/ }).count()).toBe(0));
  expect(existsSync(join(app.vault, '보조가 만든 것'))).toBe(false);
  expect(app.errors).toEqual([]);
});

it('에이전트 설정 화면에서 전역 권한 정책과 허용된 웹사이트 주소를 관리한다', async () => {
  await app.page.getByRole('tab', { name: /AI 채팅/ }).click();
  await chat().getByRole('button', { name: /에이전트 연결/ }).click();
  await app.page.getByRole('menuitem', { name: /에이전트 설정/ }).click();
  const perms = app.page.getByRole('region', { name: '권한 및 웹 허용' });
  await perms.waitFor();
  await perms.getByText('저장된 도구 항상 허용이 없습니다.').waitFor();
  await perms.screenshot({ path: 'out/e2e/agent-permissions.png' });
  await perms.getByLabel('허용할 웹 주소').fill('http://localhost:5190/');
  await perms.getByRole('button', { name: '허용 추가' }).click();
  await perms.getByText('localhost:5190').waitFor();
  await perms.getByRole('button', { name: 'localhost:5190 페이지 읽기·열기 허락 거두기' }).click();
  await perms.getByText('항상 허용된 웹사이트 주소가 없습니다.').waitFor();
  expect(app.errors).toEqual([]);
});
