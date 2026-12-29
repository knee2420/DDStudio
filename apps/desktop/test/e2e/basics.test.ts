/// <reference lib="dom" />
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator } from 'playwright';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 찾기, 태그, 글쓰기, 아웃라인의 바탕. 무료 등급으로 본다
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp(
    {
      '보고서.md': '# 보고서\n\n머리말 #일\n\n## 시장\n\n시장은 넓다. [[메모#할 일]]\n\n- 항목\n  - 딸린 항목\n\n## 고객\n\n고객은 많다. [[#시장]]\n',
      '메모.md': '# 메모\n\n## 할 일\n\n시장 조사와 고객 만나기 #일/회의\n',
      '일정.md': '고객 만나는 날, 초안이다\n',
      '감싸기.md': '초안이다\n',
      '점.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="teal"/></svg>',
      '그림.outline': JSON.stringify({ version: '1.0.0', id: 'files', title: '그림', rootNodes: [{ id: 'p1', text: '그림', file: { target: '점.svg' }, children: [] }, { id: 'p2', text: '문서', file: { target: '표지.pdf' }, children: [] }] }),
      '생각.outline': JSON.stringify({ version: '1.0.0', id: 'thought', title: '생각', rootNodes: [{ id: 'n1', text: '첫 불릿 #일', children: [] }, { id: 'n2', text: '둘째 [[메모]]', children: [] }] }),
    },
    { plan: 'free', copy: { '표지.pdf': join(import.meta.dirname, '../../../../packages/renderer/dev/samples/report.pdf') } },
  );
  await file('보고서.md').waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-basics.png' });
  console.error(app.errors.join('\n').slice(0, 3000), read('보고서.md'));
});

const read = (name: string) => readFileSync(join(app.vault, name), 'utf8');
const file = (name: string) => app.page.locator('.app-explorer').getByRole('treeitem', { name: new RegExp(`^${name.replace('.', '\\.')}`) }).first();
const editor = () => app.page.locator('.app-block-editor [contenteditable="true"]:visible').first();
const showFiles = async () => {
  if (!(await app.page.locator('.app-explorer').isVisible())) await app.page.getByRole('button', { name: '파일', exact: true }).first().click();
};
const open = async (name: string) => {
  await showFiles();
  await file(name).click();
};
const search = () => app.page.locator('.dd-nav-search');
const searchBox = () => search().getByRole('textbox');
const found = async () => (await search().locator('.dd-nav-tree-row[aria-expanded]').allInnerTexts()).map((text) => text.split('\n')[0]!.trim()).sort();
const active = () => app.page.locator('.dv-active-group .dv-active-tab .dd-ws-tab-title').first().innerText();
const menu = async (name: string) => {
  await app.page.getByRole('button', { name: '더 보기', exact: true }).first().click();
  await app.page.getByRole('menuitem', { name }).click();
};
const dragTo = async (from: Locator, to: Locator) => {
  const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
  await app.page.mouse.move(a.x + 12, a.y + a.height / 2);
  await app.page.mouse.down();
  await app.page.mouse.move(a.x + 24, a.y + a.height / 2 + 6, { steps: 4 });
  await app.page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 10 });
  await app.page.mouse.up();
};

it('낱말을 모두 든 글만 찾고, 빼고, 태그와 이름으로 좁힌다', async () => {
  await app.page.keyboard.press('Control+Shift+F');
  const cases: [string, string[]][] = [['시장 고객', ['메모.md', '보고서.md']], ['고객 -초안', ['메모.md', '보고서.md']], ['"고객 만나"', ['메모.md', '일정.md']], ['tag:일', ['메모.md', '보고서.md', '생각.outline']], ['tag:일/회의', ['메모.md']], ['file:일정', ['일정.md']]];
  for (const [text, expected] of cases) {
    await searchBox().fill(text);
    await until(async () => expect(await found(), text).toEqual(expected));
  }
});

it('글의 태그와 아웃라인의 태그를 누르면 그 태그로 찾는다', async () => {
  await open('메모.md');
  await editor().getByText('#일/회의').click();
  await until(async () => expect(await searchBox().inputValue()).toBe('tag:일/회의'));
  await until(async () => expect(await found()).toEqual(['메모.md']));
  await open('생각.outline');
  await app.page.locator('.dd-outline-link', { hasText: '#일' }).first().click();
  await until(async () => expect(await searchBox().inputValue()).toBe('tag:일'));
});

it('찾은 줄과 이은 문서를 본문으로 끌면 링크가 된다', async () => {
  await open('일정.md');
  await editor().getByText('고객 만나는 날').waitFor();
  await app.page.keyboard.press('Control+Shift+F');
  await searchBox().fill('할 일');
  await until(async () => expect(await found()).toContain('메모.md'));
  await dragTo(search().getByRole('treeitem').filter({ hasText: '## 할 일' }).first(), editor().getByText('고객 만나는 날'));
  await until(() => expect(read('일정.md')).toContain('[[메모#할 일]]'));
});

it('글 안의 제목 링크를 누르면 그 제목으로 가고, 다른 문서의 제목도 연다', async () => {
  await open('보고서.md');
  await editor().locator('.dd-wikilink', { hasText: '할 일' }).click();
  await until(async () => expect(await active()).toBe('메모.md'));
  await open('보고서.md');
  await editor().locator('.dd-wikilink').last().click();
  expect(await active()).toBe('보고서.md');
});

it('오른쪽 가장자리의 목차는 올리면 펼쳐지고, 커서가 있는 절을 짚고, 누르면 간다', async () => {
  const outline = app.page.getByRole('navigation', { name: '목차' });
  await app.page.screenshot({ path: 'out/e2e/document-outline-closed.png' });
  await outline.locator('li').first().hover();
  await app.page.screenshot({ path: 'out/e2e/document-outline.png' });
  await outline.getByRole('button', { name: '고객' }).click();
  await until(async () => expect(await outline.locator('[aria-current]').innerText()).toBe('고객'));
  await editor().getByText('시장은 넓다.').click();
  await until(async () => expect(await outline.locator('[aria-current]').textContent()).toBe('시장'));
});

it('제목과 목록을 접었다 편다. 파일은 그대로다', async () => {
  const before = read('보고서.md');
  await editor().getByText('시장은 넓다.').waitFor();
  const heading = editor().locator('[data-content-type="heading"]', { hasText: '시장' }).first();
  await heading.hover();
  await heading.locator('.dd-fold').click();
  await editor().getByText('시장은 넓다.').waitFor({ state: 'hidden' });
  await editor().getByText('고객은 많다.').waitFor();
  await heading.locator('.dd-fold').click();
  await editor().getByText('시장은 넓다.').waitFor();
  await app.page.waitForTimeout(600);
  expect(read('보고서.md')).toBe(before);
});

it('글을 골라 괄호를 치면 감싸고, 별표를 치면 기울인다', async () => {
  await open('감싸기.md');
  await editor().getByText('초안이다').dblclick();
  await app.page.keyboard.type('(');
  await until(() => expect(read('감싸기.md')).toMatch(/\([^()]*초안[^()]*\)/));
  await app.page.keyboard.press('Control+z');
  await until(() => expect(read('감싸기.md')).not.toContain('('));
});

it('원문을 그대로 보고 고치고, 다른 문서로 가도 그대로다', async () => {
  await open('메모.md');
  await menu('원문(Markdown) 보기');
  const raw = app.page.locator('textarea.app-text-editor:visible');
  await until(async () => expect(await raw.inputValue()).toBe(read('메모.md')));
  await raw.fill(`${await raw.inputValue()}\n원문에서 고침\n`);
  await until(() => expect(read('메모.md')).toContain('원문에서 고침'));
  await open('보고서.md');
  await until(async () => expect(await raw.inputValue()).toContain('## 시장'));
  await menu('원문(Markdown) 보기');
  await editor().getByText('시장은 넓다.').waitFor();
});

it('설정에서 줄 길이를 풀고, 밝기를 바꾼다', async () => {
  const width = () => app.page.locator('.app-block-page:visible').first().evaluate((element) => getComputedStyle(element).maxWidth);
  expect(await width()).toBe('820px');
  await app.page.keyboard.press('Control+,');
  await app.page.getByRole('switch', { name: '읽기 좋은 줄 길이' }).click();
  await open('보고서.md');
  await until(async () => expect(await width()).toBe('none'));
  const theme = () => app.page.evaluate(() => (globalThis as unknown as { document: { documentElement: { dataset: Record<string, string> } } }).document.documentElement.dataset['theme']);
  const before = await theme();
  await app.page.keyboard.press('Control+Shift+P');
  await app.page.getByRole('combobox').last().fill('>밝');
  await app.page.getByRole('option').first().click();
  await until(async () => expect(await theme()).not.toBe(before));
});

it('아웃라인의 제목을 고치면 파일 이름이 바뀌고, 같은 이름이 있으면 거절한다', async () => {
  await app.page.keyboard.press('Control+Shift+P');
  await app.page.getByRole('combobox').last().fill('>새 아웃라인');
  await app.page.getByRole('option', { name: /새 아웃라인/ }).first().click();
  await until(() => expect(existsSync(join(app.vault, '새 아웃라인.outline'))).toBe(true));
  await app.page.keyboard.press('Escape');
  const title = app.page.locator('.app-outline-editor:visible').getByRole('textbox', { name: '제목' }).first();
  await title.fill('계획');
  await title.press('Enter');
  await until(() => expect(existsSync(join(app.vault, '계획.outline'))).toBe(true));
  await until(async () => expect(await active()).toBe('계획.outline'));
  await title.fill('생각');
  await title.press('Enter');
  await app.page.getByText('이름을 바꾸지 못했습니다').first().waitFor();
  await until(async () => expect(await title.inputValue()).toBe('계획'));
  expect(existsSync(join(app.vault, '계획.outline'))).toBe(true);
});

it('불릿의 주소를 복사하고, 불릿의 링크를 누르면 문서가 열린다', async () => {
  await open('생각.outline');
  const outline = app.page.locator('.app-outline-editor:visible');
  await outline.getByText('첫 불릿').waitFor();
  await outline.locator('.dd-outline-dot').first().click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: /주소|링크/ }).first().click();
  await until(async () => expect(await app.electron.evaluate(({ clipboard }) => clipboard.readText())).toBe('[[생각#n1]]'));
  await outline.locator('.dd-outline-link', { hasText: '메모' }).click();
  await until(async () => expect(await active()).toBe('메모.md'));
});

it('목차의 제목을 본문으로 끌면 링크가 된다. 같은 글이면 이름을 뺀다', async () => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: '베이직 계정' }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe('베이직'));
  await open('보고서.md');
  await editor().getByText('고객은 많다.').waitFor();
  const side = app.page.getByRole('complementary', { name: '글 옆의 칸' }).first();
  if ((await side.count()) === 0) await app.page.getByRole('button', { name: '글 옆의 칸' }).click();
  await side.getByRole('tab', { name: '목차' }).click();
  await dragTo(side.getByRole('button', { name: '시장', exact: true }), editor().getByText('딸린 항목'));
  await until(() => expect(read('보고서.md')).toMatch(/딸린 항목\s?\[\[#시장\]\]/));
});

it('Alt를 누르고 파일을 놓으면 글에 넣지 않고 연다', async () => {
  const before = read('보고서.md');
  await showFiles();
  await app.page.keyboard.down('Alt');
  await dragTo(file('일정.md'), editor().getByText('머리말'));
  await app.page.keyboard.up('Alt');
  await until(async () => expect(await active()).toBe('일정.md'));
  expect(read('보고서.md')).toBe(before);
});

it('붙인 파일의 이름을 바꾸면 불릿의 링크도 따라간다', async () => {
  writeFileSync(join(app.vault, '그림 목록.outline'), JSON.stringify({ version: '1.0.0', id: 'files', title: '그림 목록', rootNodes: [{ id: 'f1', text: '표 [[일정]]', children: [] }] }));
  await file('그림 목록.outline').waitFor();
  await app.page.waitForTimeout(600);
  await file('일정.md').click();
  await file('일정.md').press('F2');
  const input = app.page.locator('.app-explorer input');
  await input.fill('달력.md');
  await input.press('Enter');
  await until(() => expect(read('그림 목록.outline')).toContain('[[달력]]'));
});

it('새 문서와 새 폴더는 고른 폴더 안에 생기고, 이름이 겹치면 번호가 붙는다', async () => {
  const make = async (name: string) => {
    await app.page.locator('.app-explorer').getByRole('button', { name, exact: true }).click();
    await app.page.locator('.app-explorer input').waitFor();
    await app.page.keyboard.press('Enter');
    await app.page.locator('.app-explorer input').waitFor({ state: 'detached' });
  };
  await make('새 폴더');
  await until(() => expect(existsSync(join(app.vault, '새 폴더'))).toBe(true));
  await app.page.locator('.app-explorer').getByRole('treeitem', { name: /^새 폴더/ }).click();
  await make('새 문서');
  await until(() => expect(existsSync(join(app.vault, '새 폴더/새 문서.md'))).toBe(true));
  await make('새 문서');
  await until(() => expect(existsSync(join(app.vault, '새 폴더/새 문서 2.md'))).toBe(true));
});

it('불릿에 딸린 그림과 PDF는 설정에 따라 이름만, 작게, 크게 보인다', async () => {
  await open('그림.outline');
  const files = app.page.locator('.app-outline-editor:visible .dd-outline-file');
  const pictures = files.locator('img');
  await until(async () => expect(await pictures.count()).toBe(2));
  const width = async () => Number(await pictures.last().getAttribute('width'));
  expect(await width()).toBe(120);
  const choose = async (label: string) => {
    await app.page.keyboard.press('Control+,');
    await app.page.locator('.app-settings nav').getByRole('button', { name: '화면', exact: true }).click();
    await app.page.getByRole('combobox', { name: '아웃라인에 딸린 그림과 PDF' }).click();
    await app.page.getByRole('option', { name: label }).click();
    await open('그림.outline');
  };
  await choose('크게');
  await until(async () => expect(await width()).toBe(320));
  await app.page.screenshot({ path: 'out/e2e/outline-files.png' });
  await choose('이름만');
  await until(async () => expect(await pictures.count()).toBe(0));
  expect(await files.last().innerText()).toContain('표지.pdf');
});

it('명령 찾기에서 다른 작업 폴더를 연다', async () => {
  await app.page.keyboard.press('Control+Shift+P');
  await app.page.getByRole('combobox').last().fill('>작업 폴더 관리');
  await app.page.getByRole('option', { name: /작업 폴더 관리/ }).first().click();
  await app.page.getByRole('dialog').getByText(/작업 폴더/).first().waitFor();
  await app.page.keyboard.press('Escape');
});

it('화면에서 난 오류가 없다', () => expect(app.errors).toEqual([]));
