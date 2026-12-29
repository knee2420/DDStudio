import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

// 설정에서 고친 모양이 열린 문서에 바로 닿는다
let app: RunningApp;
beforeAll(async () => {
  app = await launchApp({ '글.md': '# 큰 제목\n\n## 둘째 제목\n\n본문 글자입니다.\n\n- [ ] 할 일\n\n```js\nlet a\n```\n' });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await text().waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state !== 'fail') return;
  await app.page.screenshot({ path: 'out/e2e/failed-editor-look.png' });
  console.error(app.errors.join('\n').slice(0, 2000));
});
const text = () => app.page.locator('.app-block-editor').getByText('본문 글자입니다.');
const preview = () => app.page.locator('.app-look-preview').getByText(/^글자 크기와 자간/);
interface Style { fontSize: string; fontWeight: string; letterSpacing: string; lineHeight: string; fontFamily: string; maxWidth: string }
type Page = typeof globalThis & { getComputedStyle(element: unknown): Style };
const styleOf = (target: ReturnType<typeof text>) => target.evaluate((element) => {
  const { fontSize, fontWeight, letterSpacing, lineHeight, fontFamily, maxWidth } = (globalThis as Page).getComputedStyle(element);
  return { fontSize, fontWeight, letterSpacing, lineHeight, fontFamily, maxWidth };
});
const amount = (name: string) => app.page.getByRole('textbox', { name, exact: true });
const fill = async (name: string, value: string) => {
  await amount(name).fill(value);
  await amount(name).press('Enter');
};

it('처음 모양은 그대로다', async () => {
  expect(await styleOf(text())).toMatchObject({ fontSize: '16px', letterSpacing: 'normal', lineHeight: '24px' });
  await app.page.screenshot({ path: 'out/e2e/look-before.png' });
});

it('글자 크기, 자간, 줄 간격이 미리 보기와 문서에 함께 닿는다', async () => {
  await app.page.keyboard.press('Control+,');
  await app.page.getByRole('button', { name: '블록 에디터 외형' }).click();
  await preview().waitFor();
  await app.page.screenshot({ path: 'out/e2e/look-settings.png' });
  await app.page.getByRole('button', { name: '글자 크기 늘리기' }).click();
  await until(async () => expect((await styleOf(preview())).fontSize).toBe('17px'));
  await fill('글자 크기', '20');
  await fill('자간', '5');
  await fill('줄 간격', '2');
  await fill('글 폭', '700');
  await until(async () => expect(await styleOf(preview())).toMatchObject({ fontSize: '20px', letterSpacing: '1px', lineHeight: '40px' }));
  await app.page.screenshot({ path: 'out/e2e/look-changed.png' });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await text().waitFor();
  expect(await styleOf(text())).toMatchObject({ fontSize: '20px', letterSpacing: '1px', lineHeight: '40px' });
  expect((await styleOf(app.page.locator('.app-block-editor h1:visible'))).fontSize).toBe('60px');
  expect((await styleOf(app.page.locator('.app-block-editor pre code'))).letterSpacing).toBe('normal');
  expect((await styleOf(app.page.locator('.app-block-page:visible'))).maxWidth).toBe('700px');
  await text().hover();
  await app.page.getByRole('button', { name: '블록 메뉴 열기' }).waitFor();
  await app.page.screenshot({ path: 'out/e2e/look-document.png' });
});

it('컴퓨터에 깔린 글꼴을 찾아 고르고, 처음 값으로 되돌린다', async () => {
  await app.page.keyboard.press('Control+,');
  await app.page.getByRole('button', { name: '본문 글꼴 목록 열기' }).click();
  await app.page.getByRole('option').first().waitFor();
  await app.page.getByRole('combobox', { name: '본문 글꼴' }).fill('Consolas');
  await app.page.getByRole('option', { name: 'Consolas', exact: true }).click();
  await until(async () => expect((await styleOf(preview())).fontFamily).toMatch(/^"?Consolas/));
  await app.page.screenshot({ path: 'out/e2e/look-font.png' });
  for (const name of ['본문 글꼴', '글자 크기', '자간', '줄 간격', '글 폭']) await app.page.getByRole('button', { name: `${name} 처음 값으로` }).click();
  await until(async () => expect(await styleOf(preview())).toMatchObject({ fontSize: '16px', letterSpacing: 'normal', lineHeight: '24px' }));
  expect((await styleOf(preview())).fontFamily).not.toContain('Consolas');
});

it('제목은 단계마다 따로 정한다. 다른 단계는 그대로다', async () => {
  const heading = (level: number) => app.page.locator(`.app-look-preview h${level}`);
  await heading(1).waitFor();
  await app.page.getByRole('button', { name: '제목2', exact: true }).click();
  await heading(2).waitFor();
  await fill('제목 크기', '1.5');
  await fill('제목 굵기', '400');
  await fill('제목 자간', '-5');
  await fill('제목 줄 간격', '1.2');
  await fill('제목 위 간격', '40');
  await until(async () => expect(await styleOf(heading(2))).toMatchObject({ fontSize: '24px', fontWeight: '400', letterSpacing: '-1.2px', lineHeight: '28.8px' }));
  await app.page.screenshot({ path: 'out/e2e/look-heading.png' });
  await app.page.getByRole('treeitem', { name: /^글/ }).click();
  await text().waitFor();
  const inDocument = (level: number) => app.page.locator(`.app-block-editor h${level}:visible`);
  expect(await styleOf(inDocument(1))).toMatchObject({ fontSize: '48px', fontWeight: '700', letterSpacing: 'normal', lineHeight: '72px' });
  expect(await styleOf(inDocument(2))).toMatchObject({ fontSize: '24px', fontWeight: '400', letterSpacing: '-1.2px' });
  await app.page.screenshot({ path: 'out/e2e/look-heading-document.png' });
});
