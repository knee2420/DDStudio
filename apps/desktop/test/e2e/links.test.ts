import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchApp, runScript, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '회의록.md': '# 결정\n\n예산은 그대로 둔다.\n', '일/계획.md': '# 다음 할 것\n\n[[회의록]]을 보고 봄예산을 짠다. #일/봄\n\n[[없는 글]]\n', '일/메모.outline': '', '모음.md': ':::video {src="매체/영상.mp4"} :::\n\n:::audio {src="매체/소리.mp3" controls preload="metadata"} :::\n\n:::pdf {src="매체/보고서.pdf"} :::\n\n![그림](매체/그림.png)\n', '매체/영상.mp4': 'x', '매체/소리.mp3': 'x', '매체/보고서.pdf': 'x', '매체/그림.png': 'x' }, { args: ['--agent-provider=scripted'] });
  await app.page.getByRole('treeitem', { name: /회의록/ }).click();
});
afterAll(() => app?.close());
const disk = (uri: string) => readFileSync(join(app.vault, uri), 'utf8');
const links = () => app.page.locator('.app-links');

it('보고 있는 문서를 이은 문서가 줄과 제목까지 보이고, 누르면 그 자리로 간다', async () => {
  await app.page.getByRole('button', { name: /오른쪽 칸/ }).click();
  await app.page.getByRole('tab', { name: '연결' }).click();
  const back = links().getByRole('region', { name: '이 문서를 이은 문서' });
  await back.getByText('다음 할 것').waitFor();
  await links().getByText('끊긴 링크가 있는 문서 1').click();
  await links().getByText('없는 글').waitFor();
  await app.page.screenshot({ path: 'out/e2e/backlinks.png' });
  await back.getByRole('button', { name: /봄예산을 짠다/ }).click();
  await app.page.locator('.app-document').getByText('봄예산을 짠다').waitFor();
  await links().getByRole('region', { name: '이 문서가 이은 문서' }).getByRole('button', { name: /회의록/ }).waitFor();
});

it('붙여 쓴 한글도 폴더 전체에서 찾는다', async () => {
  await app.page.keyboard.press('Control+Shift+F');
  await app.page.locator('.dd-nav-search input').first().fill('예산');
  await app.page.getByText('봄예산을 짠다').last().waitFor();
  await app.page.getByText('예산은 그대로').last().waitFor();
});

it('이름을 바꾸면 열려 있는 문서의 링크까지 새 이름을 가리킨다', async () => {
  await app.page.getByRole('button', { name: '파일', exact: true }).first().click();
  await app.page.getByRole('treeitem', { name: /회의록/ }).click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: /이름 바꾸기/ }).click();
  await app.page.getByRole('tree').getByRole('textbox').waitFor();
  await app.page.keyboard.press('Control+A');
  await app.page.keyboard.type('주간 회의.md');
  await app.page.keyboard.press('Enter');
  await until(() => expect(disk('일/계획.md')).toContain('[[주간 회의]]을 보고 봄예산을'));
  expect(existsSync(join(app.vault, '주간 회의.md'))).toBe(true);
  await app.page.getByText('문서 1개의 링크 1곳을 새 이름으로 고쳤습니다').waitFor();
  await app.page.locator('.app-document').getByText('주간 회의').first().waitFor();
  await app.page.getByRole('treeitem', { name: /주간 회의/ }).click();
  await links().getByRole('region', { name: '이 문서를 이은 문서' }).getByText('다음 할 것').waitFor();
});

it('폴더 이름을 바꾸면 그림, 영상, 소리, PDF 블록이 모두 따라간다', async () => {
  await app.page.getByRole('treeitem', { name: /^매체/ }).click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: /이름 바꾸기/ }).click();
  await app.page.getByRole('tree').getByRole('textbox').waitFor();
  await app.page.keyboard.press('Control+A');
  await app.page.keyboard.type('새 자료');
  await app.page.keyboard.press('Enter');
  await until(() => expect(disk('모음.md')).toBe(':::video {src="새 자료/영상.mp4"} :::\n\n:::audio {src="새 자료/소리.mp3" controls preload="metadata"} :::\n\n:::pdf {src="새 자료/보고서.pdf"} :::\n\n![그림](새%20자료/그림.png)\n'));
});

it('에이전트도 태그와 이어진 문서를 찾는다', async () => {
  const run = await runScript(app.page, ['files.find {"how":"tag","query":"#일"}', 'files.find {"how":"linked","query":"주간 회의.md"}', 'files.find {"how":"text","query":"예산","within":["일"]}']);
  expect((await run.end()).activities.map(({ text }) => text)).toEqual(['"#일" · 1개', '"주간 회의.md" · 1개', '"예산" · 문서 1개에서 1곳']);
  expect(app.errors).toEqual([]);
});
