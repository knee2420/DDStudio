import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 다른 앱에서 쓰던 볼트를 그대로 연다. 표기는 보기 좋게 읽히고, 파일은 그대로 남는다
const samples = resolve(import.meta.dirname, '../../../../packages/renderer/dev/samples');
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const NOTE = [
  '# 모음', '첫 줄 ==칠한 글==과 [[없는 문서]]와 [[조사#^core|핵심]]이다. %%나만 보는 말%%', '값은 $x^2$이다.', '$$\n\\frac{a}{b}\n$$', '![[그림.png|240]]', '![[조사#^core]]', '![[조사#방법#설문]]',
  '![[생각.outline#b2]]', '![[보고서.pdf#page=2&height=300]]', '![[묶음.zip]]', '![[아직 없음]]', '[[보고서.pdf#page=3]] 그리고 [[생각.outline#b2|불릿]]', '> [!tip]- 요령\n> 접힌 글', '```mermaid\ngraph LR\n  A --> B\n```',
].join('\n\n') + '\n';
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp(
    {
      '모음.md': NOTE,
      '조사.md': `# 조사\n\n${Array.from({ length: 60 }, (_, index) => `긴 문단 ${index}`).join('\n\n')}\n\n## 방법\n\n### 설문\n\n백 명에게 물었다.\n\n## 결과\n\n### 설문\n\n다른 설문.\n\n가장 중요한 문장 ^core\n`,
      '그림.png': PIXEL,
      '묶음.zip': 'zip',
      '생각.outline': JSON.stringify({ version: '1.0.0', id: 'think', title: '생각', rootNodes: [{ id: 'a1', text: '첫 생각', children: [] }, { id: 'b2', text: '둘째 생각', children: [{ id: 'c3', text: '딸린 생각', children: [] }] }] }),
    },
    { copy: { '보고서.pdf': join(samples, 'report.pdf') } },
  );
  await app.page.getByRole('treeitem', { name: /^모음/ }).click();
  await app.page.locator('.app-block-editor .bn-editor').first().waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-embeds.png' });
  console.error(app.errors.join('\n').slice(0, 2000));
});
const editor = () => app.page.locator('.app-block-editor:visible').first();
const embed = (name: string) => editor().locator(`[data-embed="${name}"]`);
const preview = () => app.page.locator('.app-link-preview');
const disk = (name: string) => readFileSync(join(app.vault, name), 'utf8');
const back = async () => {
  await app.page.getByRole('treeitem', { name: /^모음/ }).click();
  await editor().getByText('칠한 글').waitFor();
};

it('수식과 다이어그램을 그리고, 형광펜과 콜아웃을 읽는다', async () => {
  await editor().locator('.dd-rendered-math .katex').waitFor();
  await editor().locator('.dd-math .katex-display').waitFor();
  await editor().locator('.dd-rendered-diagram svg').waitFor();
  await editor().locator('mark', { hasText: '칠한 글' }).waitFor();
  await editor().locator('.dd-callout[data-callout="tip"]').getByText('접힌 글').waitFor();
});

it('그림은 적힌 크기로, 모르는 파일은 카드로, 없는 문서는 만드는 단추로 보인다', async () => {
  const image = embed('그림.png').locator('img');
  await image.scrollIntoViewIfNeeded();
  expect(await image.evaluate((element: { clientWidth: number }) => element.clientWidth)).toBe(240);
  await embed('묶음.zip').locator('.app-embed-card').waitFor();
  await editor().getByRole('button', { name: /「아직 없음」 문서가 아직 없습니다/ }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/embeds-files.png' });
});

it('이름을 적은 블록과 겹친 제목의 아래만 넣는다. 이름은 보이지 않는다', async () => {
  await editor().locator('.dd-document-embed', { hasText: '가장 중요한 문장' }).waitFor();
  const survey = editor().locator('.dd-document-embed', { hasText: '백 명에게 물었다' });
  await survey.waitFor();
  expect(await survey.innerText()).not.toContain('다른 설문');
});

it('넣은 PDF는 적힌 쪽과 높이로 보인다', async () => {
  const pdf = embed('보고서.pdf');
  await pdf.scrollIntoViewIfNeeded();
  await pdf.locator('.renderer-stage img, .renderer-stage canvas').first().waitFor();
  expect(await pdf.locator('.app-embed-pdf').evaluate((element) => (element as unknown as { offsetHeight: number }).offsetHeight)).toBe(300);
  await until(async () => expect(await pdf.locator('input').first().inputValue()).toBe('2'));
  await app.page.screenshot({ path: 'out/e2e/embeds-pdf.png' });
});

it('넣은 아웃라인은 그 불릿만 보이고, 고치면 파일에 저장된다', async () => {
  const outline = embed('생각.outline');
  await outline.scrollIntoViewIfNeeded();
  await outline.getByText('딸린 생각').waitFor();
  expect(await outline.innerText()).not.toContain('첫 생각');
  await outline.getByText('딸린 생각').click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type(' 더');
  await until(() => expect(disk('생각.outline')).toContain('딸린 생각 더'));
  expect(disk('모음.md')).toBe(NOTE);
});

it('Ctrl을 누르고 링크에 올리면 그 자리를 미리 보인다. 파일 목록에서도 된다', async () => {
  await editor().getByText('핵심', { exact: true }).scrollIntoViewIfNeeded();
  await editor().getByText('핵심', { exact: true }).hover();
  await app.page.waitForTimeout(600);
  expect(await preview().count()).toBe(0);
  await app.page.keyboard.down('Control');
  await preview().getByText('가장 중요한 문장').waitFor();
  await app.page.screenshot({ path: 'out/e2e/embeds-preview.png' });
  await app.page.getByRole('treeitem', { name: /^그림/ }).hover();
  await preview().locator('img').waitFor();
  await app.page.keyboard.up('Control');
  await app.page.keyboard.press('Escape');
  await preview().waitFor({ state: 'detached' });
});

it('읽기 보기에서는 그냥 올려도 보이고, 주석은 숨는다', async () => {
  expect(await editor().locator('.dd-comment').isVisible()).toBe(true);
  await app.page.getByRole('button', { name: '읽기 보기' }).click();
  await until(async () => expect(await editor().locator('.dd-comment').isVisible()).toBe(false));
  await editor().getByText('핵심', { exact: true }).hover();
  await preview().getByText('가장 중요한 문장').waitFor();
  await app.page.getByRole('button', { name: '읽기 보기' }).click();
  await app.page.keyboard.press('Escape');
});

it('링크를 누르면 그 블록, 그 쪽, 그 불릿에서 열린다', async () => {
  await editor().getByText('핵심', { exact: true }).click();
  const line = editor().getByText('가장 중요한 문장');
  await until(async () => expect(await line.evaluate((element: { getBoundingClientRect(): { top: number } }) => element.getBoundingClientRect().top)).toBeLessThan(800));
  await back();
  await editor().locator('.dd-wikilink[data-heading="page=3"]').click();
  await until(async () => expect(await app.page.getByRole('toolbar', { name: '보기 도구' }).locator('visible=true').locator('input').first().inputValue()).toBe('3'));
  await back();
  await editor().locator('.dd-wikilink', { hasText: '불릿' }).click();
  await app.page.locator('.app-outline-editor:visible').getByText('둘째 생각').waitFor();
});

it('없는 문서의 링크는 흐리고, 생기면 또렷해진다', async () => {
  await back();
  const link = editor().locator('.dd-wikilink', { hasText: '없는 문서' });
  const opacity = () => link.evaluate((element: object) => Number((globalThis as unknown as { getComputedStyle(of: object): { opacity: string } }).getComputedStyle(element).opacity));
  await until(async () => expect(await opacity()).toBeLessThan(1));
  writeFileSync(join(app.vault, '없는 문서.md'), '이제 있다\n');
  await until(async () => expect(await opacity()).toBe(1));
});

it('글을 골라 형광펜을 칠하면 == ==로 저장되고 나머지는 그대로다', async () => {
  await editor().getByText('값은').click({ clickCount: 1 });
  await app.page.keyboard.press('Home');
  await app.page.keyboard.press('Shift+ArrowRight');
  await app.page.getByRole('button', { name: '형광펜' }).click();
  await until(() => expect(disk('모음.md')).toBe(NOTE.replace('값은', '==값==은')));
  expect(app.errors.filter((error) => !/Autofill|ERR_/.test(error))).toEqual([]);
});

it('BlockNote PDF 블록도 우리 렌더러로 적힌 쪽과 높이대로 그린다', async () => {
  writeFileSync(join(app.vault, 'pdf블록.md'), ':::pdf {src="보고서.pdf" page="2" height="320"} :::\n');
  await app.page.getByRole('treeitem', { name: /^pdf블록/ }).click();
  const host = editor().locator('.dd-pdf-host');
  await host.locator('.renderer-stage img, .renderer-stage canvas').first().waitFor();
  expect(await host.locator('iframe').count()).toBe(0);
  expect(await host.locator('.app-embed-pdf').evaluate((element) => (element as unknown as { offsetHeight: number }).offsetHeight)).toBe(320);
  await until(async () => expect(await host.locator('input').first().inputValue()).toBe('2'));
});

it('PDF 블록을 넘겨 읽고 쪽을 적어 옮겨도 문서는 그대로다', async () => {
  const before = disk('pdf블록.md');
  const host = editor().locator('.dd-pdf-host');
  const page = host.locator('input').first();
  const stage = (await host.locator('.renderer-stage').boundingBox())!;
  await app.page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  for (let turn = 0; turn < 12; turn += 1) await app.page.mouse.wheel(0, 400);
  await until(async () => expect(await page.inputValue()).not.toBe('2'));
  await page.click();
  await app.page.keyboard.press('Control+A');
  await app.page.keyboard.press('Backspace');
  await app.page.keyboard.type('1');
  await app.page.keyboard.press('Enter');
  await until(async () => expect(await page.inputValue()).toBe('1'));
  // 저장은 글이 바뀐 뒤 잠깐 있다가 된다
  await app.page.waitForTimeout(1500);
  expect(disk('pdf블록.md')).toBe(before);
  await app.page.screenshot({ path: 'out/e2e/pdf-block-read.png' });
});

it('PDF 안을 누르고 끌고 지우는 키를 눌러도 블록이 골라지거나 지워지지 않는다. 여백으로 고르면 테두리만 두른다', async () => {
  const given = '글 앞\n\n:::pdf {src="보고서.pdf" page="1" height="320"} :::\n\n![[보고서.pdf#page=1&height=300]]\n\n글 뒤\n';
  writeFileSync(join(app.vault, 'pdf조작.md'), given);
  await app.page.getByRole('treeitem', { name: /^pdf조작/ }).click();
  await until(async () => expect(await editor().locator('.app-embed-pdf .renderer-stage').count()).toBe(2));
  const picked = () => editor().locator('.ProseMirror-selectednode').count();
  const mouse = app.page.mouse;
  for (const [name, box] of [['block', editor().locator('.dd-pdf-host .app-embed-pdf')], ['embed', editor().locator('.app-embed .app-embed-pdf')]] as const) {
    await box.scrollIntoViewIfNeeded();
    await box.locator('.renderer-stage img, .renderer-stage canvas').first().waitFor();
    await editor().getByText('글 앞').click();
    const stage = (await box.locator('.renderer-stage').boundingBox())!;
    await mouse.move(stage.x + stage.width * 0.3, stage.y + 60);
    await mouse.down();
    await mouse.move(stage.x + stage.width * 0.7, stage.y + 130, { steps: 8 });
    expect(await picked()).toBe(0);
    await app.page.screenshot({ path: `out/e2e/pdf-${name}-dragging.png` });
    await mouse.up();
    expect(await picked()).toBe(0);
    for (const key of ['Backspace', 'Delete', 'x']) await app.page.keyboard.press(key);
    expect(await editor().locator('.app-embed-pdf').count()).toBe(2);
  }
  const frame = editor().locator('.dd-pdf-frame');
  await frame.scrollIntoViewIfNeeded();
  await frame.click({ position: { x: 80, y: 3 } });
  await until(async () => expect(await picked()).toBe(1));
  await app.page.getByRole('button', { name: 'PDF 교체' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/pdf-block-picked.png' });
  await frame.locator('.renderer-stage').click();
  await until(async () => expect(await picked()).toBe(0));
  await app.page.keyboard.press('Delete');
  // 저장은 글이 바뀐 뒤 잠깐 있다가 된다
  await app.page.waitForTimeout(1500);
  expect(disk('pdf조작.md')).toBe(given);
});

it('한 문서에 같은 PDF를 여러 번 넣어도 모두 그려진다', async () => {
  writeFileSync(join(app.vault, '두 번.md'), '![[보고서.pdf#height=200]]\n\n![[보고서.pdf#height=200]]\n\n:::pdf {src="보고서.pdf" height="200"} :::\n\n:::pdf {src="보고서.pdf" height="200"} :::\n');
  await app.page.getByRole('treeitem', { name: /^두 번/ }).click();
  await until(async () => expect(await editor().locator('.app-embed-pdf').count()).toBe(4));
  for (const box of await editor().locator('.app-embed-pdf').all()) {
    await box.scrollIntoViewIfNeeded();
    await box.locator('.renderer-stage img, .renderer-stage canvas').first().waitFor();
  }
  await app.page.screenshot({ path: 'out/e2e/pdf-twice.png' });
});
