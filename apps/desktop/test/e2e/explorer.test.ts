import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator } from 'playwright';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 파일 목록의 일. 바탕 기능이라 무료 등급으로 본다
let app: RunningApp;
let outside: string;
beforeAll(async () => {
  outside = mkdtempSync(join(tmpdir(), 'dd-outside-'));
  mkdirSync(join(outside, '묶음', '안쪽'), { recursive: true });
  writeFileSync(join(outside, '바깥.md'), '# 바깥\n');
  writeFileSync(join(outside, '묶음', '하나.md'), '하나\n');
  writeFileSync(join(outside, '묶음', '안쪽', '둘.md'), '둘\n');
  writeFileSync(join(outside, '사진.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  app = await launchApp(
    { '가.md': '# 가\n\n첫 줄\n', '나.md': '# 나\n\n[[가]]\n', '다.md': '# 다\n', '알수없음.xyz': '1', '폴더/안.md': '# 안\n', '폴더/깊은/끝.md': '# 끝\n', '.obsidian/app.json': '{}', '.trash/버린.md': '버림\n' },
    { plan: 'free' },
  );
  const at = (name: string, day: number) => utimesSync(join(app.vault, name), new Date(2026, 0, day), new Date(2026, 0, day));
  at('가.md', 2);
  at('나.md', 3);
  at('다.md', 1);
  await row('가.md').waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-explorer.png' });
  console.error(app.errors.join('\n').slice(0, 3000));
});

const tree = () => app.page.locator('.app-explorer');
const row = (name: string) => tree().getByRole('treeitem', { name: new RegExp(`^${name.replace('.', '\\.')}`) }).first();
const files = async () => (await tree().getByRole('treeitem').allInnerTexts()).map((text) => text.trim()).filter((text) => /^[가-다]\.md$/.test(text));
const viewMenu = async (name: string) => {
  await app.page.getByRole('button', { name: '목록 보기 방식' }).click();
  await app.page.getByText(name, { exact: true }).last().click();
};
const rowMenu = async (name: string, item: string) => {
  await row(name).click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: item }).click();
};
/** 컴퓨터의 파일을 끌어 온다. 브라우저의 끌기와 같은 길로 들어간다 */
const dropFiles = async (target: Locator, paths: string[], { hover = 0, at }: { hover?: number; at?: { x: number; y: number } } = {}) => {
  const box = (await target.boundingBox())!;
  const point = at ?? { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  const cdp = await app.page.context().newCDPSession(app.page);
  const send = (type: 'dragEnter' | 'dragOver' | 'drop') => cdp.send('Input.dispatchDragEvent', { type, ...point, data: { items: [], files: paths, dragOperationsMask: 1 } });
  await send('dragEnter');
  await send('dragOver');
  if (hover) await app.page.waitForTimeout(hover);
  await send('dragOver');
  const over = await app.page.locator('.dd-nav-tree [data-drop], .dd-nav-tree [data-drag-target], .dd-nav-tree-row[data-over]').count();
  await send('drop');
  await cdp.detach();
  return over;
};

it('숨은 폴더는 보이지 않고, 열 수 없는 파일은 흐리다', async () => {
  const names = (await tree().getByRole('treeitem').allInnerTexts()).join(' ');
  expect(names).not.toMatch(/obsidian|trash/);
  expect(await tree().locator('.app-explorer-closed').allInnerTexts()).toEqual(['알수없음.xyz']);
});

it('이름과 날짜로 여섯 가지 차례로 늘어놓고, 껐다 켜도 그대로다', async () => {
  const expected = { '이름 거꾸로': ['다.md', '나.md', '가.md'], '고친 날짜: 새것부터': ['나.md', '가.md', '다.md'], '고친 날짜: 옛것부터': ['다.md', '가.md', '나.md'], '이름 차례': ['가.md', '나.md', '다.md'] };
  for (const [name, order] of Object.entries(expected)) {
    await viewMenu(name);
    await until(async () => expect(await files()).toEqual(order));
  }
  await viewMenu('만든 날짜: 새것부터');
  await until(async () => expect(await files()).toHaveLength(3));
  await viewMenu('이름 거꾸로');
  await until(async () => expect(await files()).toEqual(['다.md', '나.md', '가.md']));
  await app.page.waitForTimeout(500);
  await app.restart();
  await until(async () => expect(await files()).toEqual(['다.md', '나.md', '가.md']));
  await viewMenu('이름 차례');
});

it('모두 펴고 모두 접는다', async () => {
  await viewMenu('모두 펴기');
  await row('끝.md').waitFor();
  await viewMenu('모두 접기');
  await until(async () => expect(await row('안.md').count()).toBe(0));
});

it('연 문서를 짚고, 켜 두면 접힌 폴더를 펴서 찾아 보인다', async () => {
  await row('가.md').click();
  await until(async () => expect(await tree().locator('[data-current]').innerText()).toContain('가.md'));
  await viewMenu('연 문서를 목록에서 찾아 보이기');
  await app.page.keyboard.press('Control+p');
  await app.page.getByRole('combobox').last().fill('끝');
  await app.page.getByRole('option', { name: /끝/ }).first().click();
  await until(async () => expect(await tree().locator('[data-current]').innerText()).toContain('끝.md'));
  await viewMenu('연 문서를 목록에서 찾아 보이기');
});

it('사본을 만들면 번호가 붙고, 경로를 복사한다', async () => {
  await rowMenu('가.md', '사본 만들기');
  await until(() => expect(readdirSync(app.vault)).toContain('가 2.md'));
  await app.page.keyboard.press('Escape');
  expect(readFileSync(join(app.vault, '가 2.md'), 'utf8')).toBe('# 가\n\n첫 줄\n');
  await rowMenu('나.md', '경로 복사');
  await until(async () => expect(await app.electron.evaluate(({ clipboard }) => clipboard.readText())).toBe('나.md'));
});

it('폴더를 골라 옮기면 이은 링크도 따라간다', async () => {
  await rowMenu('가.md', '다른 폴더로 옮기기…');
  const dialog = app.page.getByRole('dialog');
  expect(await dialog.getByRole('button', { name: '맨 위' }).isDisabled()).toBe(true);
  await dialog.getByRole('textbox', { name: '폴더 찾기' }).fill('깊은');
  await dialog.getByRole('button', { name: '폴더/깊은' }).click();
  await until(() => expect(existsSync(join(app.vault, '폴더/깊은/가.md'))).toBe(true));
  expect(existsSync(join(app.vault, '가.md'))).toBe(false);
});

it('여러 개를 한 번에 옮기고 링크도 한 번에 고친다. 하나라도 못 옮기면 모두 제자리에 둔다', async () => {
  const write = (path: string, text: string) => writeFileSync(join(app.vault, path), text);
  const disk = (path: string) => readFileSync(join(app.vault, path), 'utf8');
  mkdirSync(join(app.vault, '모음'));
  mkdirSync(join(app.vault, '옛 모음'));
  for (const name of ['짐 1', '짐 2']) write(`옛 모음/${name}.md`, `# ${name}\n`);
  // 이름만 적은 링크는 옮겨도 이어지므로 그대로 둔다
  write('짐 목록.md', '[하나](옛%20모음/짐%201.md) [[옛 모음/짐 2]] [[짐 2]]\n');
  const moveBoth = async (folder: string) => {
    await row('짐 1.md').click();
    await row('짐 2.md').click({ modifiers: ['Control'] });
    await row('짐 2.md').click({ button: 'right' });
    await app.page.getByRole('menuitem', { name: '다른 폴더로 옮기기…' }).click();
    await app.page.getByRole('dialog').getByRole('button', { name: folder, exact: true }).click();
  };
  await row('옛 모음').click();
  await row('짐 2.md').waitFor();
  await until(async () => expect(await callHost(app.page, 'workbench.index.links', { uri: '옛 모음/짐 2.md' })).toMatchObject({ links: { from: [{ uri: '짐 목록.md' }] } }));
  await moveBoth('모음');
  await app.page.getByText('문서 1개의 링크 2곳을 새 이름으로 고쳤습니다').waitFor();
  expect(readdirSync(join(app.vault, '모음')).sort()).toEqual(['짐 1.md', '짐 2.md']);
  expect(decodeURI(disk('짐 목록.md'))).toBe('[하나](모음/짐 1.md) [[모음/짐 2]] [[짐 2]]\n');

  for (const name of ['짐 1', '짐 2']) write(`${name}.md`, '다른 글\n');
  mkdirSync(join(app.vault, '막힌 곳'));
  write('막힌 곳/짐 2.md', '먼저 있던 글\n');
  await row('막힌 곳').waitFor();
  await row('짐 1.md').waitFor();
  await moveBoth('막힌 곳');
  await app.page.getByText('옮기지 못했습니다').first().waitFor();
  expect([existsSync(join(app.vault, '짐 1.md')), existsSync(join(app.vault, '짐 2.md'))]).toEqual([true, true]);
  expect([readdirSync(join(app.vault, '막힌 곳')), disk('막힌 곳/짐 2.md')]).toEqual([['짐 2.md'], '먼저 있던 글\n']);
});

it('컴퓨터의 파일과 폴더를 끌어다 놓으면 복사한다. 접힌 폴더는 잠깐 머물면 펴진다', async () => {
  await viewMenu('모두 접기');
  await until(async () => expect(await row('안.md').count()).toBe(0));
  await dropFiles(row('폴더'), [join(outside, '바깥.md')], { hover: 1200 });
  await until(() => expect(existsSync(join(app.vault, '폴더/바깥.md'))).toBe(true));
  await row('안.md').waitFor();
  await dropFiles(row('폴더'), [join(outside, '바깥.md'), join(outside, '묶음')]);
  await until(() => expect(existsSync(join(app.vault, '폴더/묶음/안쪽/둘.md'))).toBe(true));
  await until(() => expect(existsSync(join(app.vault, '폴더/묶음/하나.md'))).toBe(true));
  await until(() => expect(readdirSync(join(app.vault, '폴더')).filter((name) => name.startsWith('바깥'))).toHaveLength(2));
  expect(existsSync(join(outside, '묶음/안쪽/둘.md'))).toBe(true);
});

it('컴퓨터의 그림을 글에 놓으면 고른 첨부 자리에 복사하고 그 자리에 넣는다', async () => {
  await row('안.md').click();
  const editor = app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
  await editor.waitFor();
  const settings = async (choice: string, folderName?: string) => {
    await app.page.keyboard.press('Control+,');
    await app.page.getByRole('tab', { name: '문서와 링크' }).or(app.page.getByRole('button', { name: '문서와 링크' })).first().click();
    await app.page.getByRole('combobox', { name: '새 첨부 파일을 생성할 위치' }).click();
    expect(await app.page.getByRole('option', { name: '옵시디언 설정을 따름' }).count()).toBe(0);
    await app.page.getByRole('option', { name: choice }).click();
    if (folderName !== undefined) {
      await app.page.getByRole('textbox', { name: '하위 폴더 이름' }).fill(folderName);
    }
    await row('안.md').click();
    await editor.waitFor();
  };
  await dropFiles(editor, [join(outside, '사진.png')]);
  await until(() => expect(existsSync(join(app.vault, '폴더/사진.png'))).toBe(true));
  await until(() => expect(readFileSync(join(app.vault, '폴더/안.md'), 'utf8')).toContain('사진.png'));
  await settings('지정된 폴더');
  await dropFiles(editor, [join(outside, '사진.png')]);
  await until(() => expect(existsSync(join(app.vault, 'attachments/사진.png'))).toBe(true));
  await settings('현재 폴더의 하위 폴더', '이미지');
  await dropFiles(editor, [join(outside, '사진.png')]);
  await until(() => expect(existsSync(join(app.vault, '폴더/이미지/사진.png'))).toBe(true));
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
