import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from 'document-parsers';
import { openPdf } from 'renderer/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { SAMPLES } from 'document-parsers/samples';
import { callHost, launchApp, until, type RunningApp } from './app';

// 워드·엑셀·파워포인트 열기, 내보내기, 틀로 만들기, 처음 안내
let app: RunningApp;
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const DOC = '# 조사\n\n==칠한 글==과 [[메모|이은 글]], 각주[^1], $x^2$이다.\n\n| 해 | 명 |\n| --- | --- |\n| 2025 | 12 |\n\n![[그림.png|80]]\n\n[^1]: 덧붙인 말\n';
beforeAll(async () => {
  app = await launchApp(
    { '조사.md': DOC, '메모.md': '# 메모\n\n![[관람객.xlsx]]\n', '그림.png': PIXEL, '책/1장.md': '# 첫 장\n\n하나.\n', '책/2장.md': '# 둘째 장\n\n둘.\n', '깨진.docx': 'zip이 아님', ...Object.fromEntries(Object.values(SAMPLES).filter(({ name }) => !name.endsWith('.csv')).map(({ name, bytes }) => [name, bytes])) },
    { plan: null },
  );
  await app.page.getByRole('treeitem', { name: /^조사/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-formats.png' });
  console.error(app.errors.join('\n').slice(0, 3000), readdirSync(app.vault));
});

const file = (name: string) => app.page.getByRole('treeitem', { name: new RegExp(`^${name.replace('.', '\\.')}`) });
const office = () => app.page.locator('.app-office:visible');
const upgrade = () => app.page.locator('.app-upgrade');
const dialog = () => app.page.locator('.app-export');
const inVault = (name: string) => join(app.vault, name);
const bytesOf = (name: string) => new Uint8Array(readFileSync(inVault(name)));
const signIn = async (title: string) => {
  await app.page.locator('.app-account').click();
  const page = app.page.locator('.app-account-page');
  await page.waitFor();
  if ((await page.getByRole('button', { name: '로그아웃' }).count()) > 0) await page.getByRole('button', { name: '로그아웃' }).click();
  await page.getByRole('button', { name: `${title} 계정` }).click();
  await until(async () => expect(await app.page.locator('.app-account').innerText()).toBe(title));
};
const closeUpgrade = async () => {
  await upgrade().getByText('「베이직」부터').waitFor();
  await upgrade().getByRole('button', { name: '닫기', exact: true }).click();
  await upgrade().waitFor({ state: 'detached' });
};
const pickOption = async (form: ReturnType<typeof dialog>, name: string, option: string) => {
  await form.getByRole('combobox', { name }).click();
  await app.page.getByRole('option', { name: option, exact: true }).click();
};
const fromAppMenu = async (name: RegExp) => {
  await app.page.getByRole('button', { name: /메뉴$/ }).first().click();
  await app.page.getByRole('menuitem', { name: '파일' }).hover();
  await app.page.getByRole('menuitem', { name }).click();
};

it('처음 안내: 권하고, 단추를 짚고, 눌러 보면 넘어간다', async () => {
  await app.page.getByText('처음이신가요?').waitFor();
  await app.page.getByRole('button', { name: '둘러보기' }).click();
  const step = (name: string) => app.page.getByRole('dialog', { name: `처음 안내: ${name}` });
  await step('내 문서').getByRole('button', { name: '다음' }).click();
  await step('새 문서').waitFor();
  await app.page.locator('.app-explorer > header').getByRole('button', { name: '새 문서' }).click();
  await step('쓰기').waitFor();
  expect(existsSync(inVault('새 문서.md'))).toBe(true);
  await step('쓰기').getByRole('button', { name: '다음' }).click();
  await step('더 보기').getByRole('button', { name: '다음' }).click();
  await step('오른쪽 칸').getByRole('button', { name: '다음' }).click();
  await step('계정').getByRole('button', { name: '마치기' }).click();
  await step('계정').waitFor({ state: 'detached' });
});

it('무료: 워드 열기, 내보내기, 틀은 안내만 하고 본체도 막는다', async () => {
  await signIn('무료');
  await file('보고서.docx').click();
  await app.page.locator('.app-plan-notice[data-feature="office"]:visible').getByText('베이직부터 됩니다').waitFor();
  await file('조사.md').click();
  await app.page.locator('.app-block-editor:visible').first().waitFor();
  await app.page.keyboard.press('Control+Alt+E');
  await closeUpgrade();
  await fromAppMenu(/^틀로 새 문서/);
  await closeUpgrade();
  const document = { title: '조사', chapters: [{ uri: '조사.md', title: '조사', markdown: '글' }], paper: 'A4', contents: false };
  for (const [name, input] of [
    ['workbench.source.text', { uri: '보고서.docx', sourceId: null }],
    ['workbench.export.preview', { document }],
    ['workbench.export.run', { document, format: 'html', place: 'beside' }],
    ['workbench.templates.create', { templateId: 'basic-kit/report', values: { title: 'a', question: 'b' }, folder: '', today: '2026-12-29' }],
  ] as const) await expect(callHost(app.page, name, input)).rejects.toThrow(/베이직부터/);
  expect(existsSync(inVault('조사.html'))).toBe(false);
});

it('베이직: 워드의 제목과 표, 링크가 그대로 보인다', async () => {
  await signIn('베이직');
  await file('보고서.docx').click();
  await office().getByRole('heading', { name: '배경' }).waitFor();
  expect(await office().locator('strong').first().innerText()).toBe('12% 늘었다');
  expect(await office().locator('table').innerText()).toContain('2025');
  expect(await office().innerText()).not.toContain('지운 글');
  expect(await office().locator('[contenteditable="true"]').count()).toBe(0);
});
it('엑셀, 파워포인트, 한글, 전자책도 열리고, 깨진 파일은 까닭을 말한다', async () => {
  for (const [name, text] of [['관람객.xlsx', '2026-01-01'], ['발표.pptx', '천천히 말하기'], ['공문.hwpx', '안내 말씀'], ['책.epub', '첫 장']] as const) {
    await file(name).click();
    await office().getByText(text).first().waitFor();
  }
  await file('깨진.docx').click();
  await app.page.getByText('파일이 깨졌습니다').waitFor();
});
it('에이전트가 읽는 조각도 같은 글이고, 문서에 넣으면 표로 보인다', async () => {
  const { source } = (await callHost(app.page, 'workbench.source.load', { target: { uri: '보고서.docx', sourceId: null, snapshotId: null, anchor: null, label: '' } })) as { source: { sourceId: string } };
  const { pieces } = (await callHost(app.page, 'workbench.source.read', { sourceId: source.sourceId, page: null })) as { pieces: { text: string }[] };
  expect(pieces.map(({ text }) => text)).toEqual(expect.arrayContaining(['배경', '첫째', '2025']));
  await file('메모.md').click();
  await app.page.locator('.app-embed-office').getByText('관람객').waitFor();
});

const openExport = async (name: string) => {
  await file(name).click();
  await app.page.locator('.app-block-editor:visible').first().waitFor();
  await app.page.keyboard.press('Control+Alt+E');
  await dialog().waitFor();
};
const saveAs = async (format: string) => {
  await dialog().getByRole('radio', { name: format }).click();
  await dialog().getByRole('button', { name: '문서 옆에 저장' }).click();
  await dialog().waitFor({ state: 'detached' });
};
it('PDF: 미리 보고, 문서 옆에 저장하고, 앱에서 다시 연다', async () => {
  await openExport('조사.md');
  const preview = app.page.frameLocator('iframe[title="미리 보기"]');
  await preview.locator('mark').getByText('칠한 글').waitFor();
  expect(await preview.locator('math').count()).toBe(1);
  expect(await preview.locator('img').getAttribute('width')).toBe('80');
  await app.page.screenshot({ path: 'out/e2e/export.png' });
  await saveAs('PDF');
  await until(() => expect(existsSync(inVault('조사.pdf'))).toBe(true));
  const pdf = await openPdf(bytesOf('조사.pdf'));
  const { pages } = await pdf.run('readPieces', { pages: [1] });
  const text = pages[0]!.pieces.map((piece) => piece.text).join(' ');
  expect(text).toContain('이은 글');
  expect(text).toContain('덧붙인 말');
  expect(text).not.toMatch(/\[\[|==/);
  await pdf.close();
  await app.page.getByRole('button', { name: '열기' }).last().click();
  await app.page.locator('.app-source .renderer-pdf').waitFor();
  expect(await app.page.locator('.dv-tab').filter({ hasText: '조사.pdf' }).count()).toBe(1);
});
it('워드와 EPUB: 다시 읽으면 같은 글이고, 폴더는 한 권으로 묶인다', async () => {
  await openExport('조사.md');
  await saveAs('워드');
  await until(() => expect(existsSync(inVault('조사.docx'))).toBe(true));
  const { markdown } = parseDocument('docx', bytesOf('조사.docx')).parts[0]!;
  expect(markdown).toContain('# 조사');
  expect(markdown).toContain('| 2025 | 12 |');
  await file('책').first().click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: '내보내기…' }).click();
  await dialog().getByText('「책」 문서 2개를 하나로 묶습니다').waitFor();
  await saveAs('EPUB');
  await until(() => expect(existsSync(inVault('책/책.epub'))).toBe(true));
  expect(parseDocument('epub', bytesOf('책/책.epub')).parts.map(({ name }) => name)).toEqual(['첫 장', '둘째 장']);
});
it('댓글과 참고문헌을 골라 덧붙이고, 같은 이름은 덮어쓰지 않는다', async () => {
  await openExport('조사.md');
  await callHost(app.page, 'workbench.comments.save', { threads: [{ threadId: 'thread-1', uri: '메모.md', quote: '관람객', comments: [{ commentId: 'c1', author: { kind: 'person', name: '나' }, text: '다시 세자', createdAt: 1 }], createdAt: 1, updatedAt: 1 }] });
  await saveAs('Markdown');
  await until(() => expect(existsSync(inVault('조사 2.md'))).toBe(true));
  expect(readFileSync(inVault('조사.md'), 'utf8')).toBe(DOC);
  expect(readFileSync(inVault('조사 2.md'), 'utf8')).toContain('이은 글');
});

it('틀: 채우면 만들 파일이 보이고, 만들면 열린다', async () => {
  await fromAppMenu(/^틀로 새 문서/);
  const tab = app.page.locator('.app-templates-shell');
  await tab.getByRole('article').filter({ hasText: '게임 기획서' }).getByRole('button', { name: '이 틀로 만들기' }).click();
  const form = tab.getByRole('form', { name: '게임 기획서 (GDD)' });
  expect(await form.getByRole('button', { name: '문서 만들기' }).isDisabled()).toBe(true);
  await form.getByLabel('게임 이름').fill('모래성');
  await form.getByLabel('한 문장 소개').fill('파도가 오기 전에 쌓는다');
  await pickOption(form, '장르', '퍼즐');
  await pickOption(form, '만들 폴더', '책');
  await form.getByText('책/모래성 기획서.md').click();
  await app.page.screenshot({ path: 'out/e2e/templates.png' });
  await form.getByRole('button', { name: '문서 만들기' }).click();
  await app.page.locator('.app-block-editor:visible').getByRole('heading', { name: '모래성' }).waitFor();
  const text = readFileSync(inVault('책/모래성 기획서.md'), 'utf8');
  expect(text).toMatch(/^---\ntemplate: game-kit\/gdd@1\n---/);
  expect(text).toContain('> 파도가 오기 전에 쌓는다');
});
it('틀: 만들고 에이전트에게 채우게 하면 지침과 함께 부탁이 간다', async () => {
  await fromAppMenu(/^틀로 새 문서/);
  const tab = app.page.locator('.app-templates-shell');
  await tab.getByRole('tab', { name: '허브' }).click();
  await tab.getByRole('article').filter({ hasText: '회의록' }).getByRole('button', { name: '이 틀로 만들기' }).click();
  const form = app.page.getByRole('form', { name: '회의록' });
  await form.getByLabel('회의 이름').fill('주간 회의');
  await form.getByRole('button', { name: '만들고 에이전트에게 채우게 하기' }).click();
  await app.page.getByText(/template\.guide로 지침과 기준을 보고/).first().waitFor();
  // 마지막에 고른 폴더를 기억한다
  expect(readdirSync(inVault('책')).some((name) => /^\d{4}-\d\d-\d\d 주간 회의\.md$/.test(name))).toBe(true);
});
it('화면에서 오류가 나지 않았다', () => expect(app.errors).toEqual([]));
