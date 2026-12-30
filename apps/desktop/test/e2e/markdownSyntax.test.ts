import { mkdirSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { launchApp, until, type RunningApp } from './app';

let app: RunningApp;
beforeAll(async () => {
  mkdirSync('out/e2e', { recursive: true });
  app = await launchApp({ '글.md': '# 글\n' });
  await app.page.getByRole('treeitem', { name: /^글/ }).waitFor();
});
afterAll(() => app?.close());
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail') await app.page.screenshot({ path: 'out/e2e/failed-markdownSyntax.png' });
});
const settings = () => app.page.locator('.app-settings');
const page = () => app.page.getByRole('region', { name: '문법 계약' });
const item = (name: string) => page().getByRole('listitem', { name, exact: true });

it('설정에서 문법 계약을 열고, 찾고, 실제 모습을 본다', async () => {
  await app.page.getByRole('button', { name: '설정', exact: true }).first().click();
  await settings().getByRole('button', { name: '문법 계약' }).click();
  await item('텍스트 블록').getByText('SelectionMenu').waitFor();
  await item('텍스트 블록').getByText('BlockMenu').waitFor();
  await item('콜아웃').waitFor();
  await item('다이어그램').waitFor();
  await item('영상').getByText('previewWidth', { exact: true }).first().waitFor();
  await app.page.screenshot({ path: 'out/e2e/markdownSyntax.png' });

  // 저장되지 않는 버튼이 있는 블록만 모아 본다
  await page().getByRole('button', { name: /^정리 필요/ }).click();
  await until(async () => expect(await page().locator('.app-syntax-card').evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')))).toEqual(expect.arrayContaining(['제목', '인용', '글머리 목록', '번호 목록', '체크 목록', '그 밖의 파일'])));
  expect(await page().locator('.app-syntax-card').count()).toBe(12);
  await item('제목').scrollIntoViewIfNeeded();
  await app.page.screenshot({ path: 'out/e2e/markdownSyntax-cleanup.png' });
  await item('그 밖의 파일').scrollIntoViewIfNeeded();
  await app.page.screenshot({ path: 'out/e2e/markdownSyntax-cleanup-file.png' });
  await page().getByRole('button', { name: /^전체/ }).click();

  await item('콜아웃').getByRole('button', { name: '모습 보기' }).click();
  await item('콜아웃').locator('.dd-callout').waitFor();
  await page().getByRole('searchbox').fill('youtube');
  await until(async () => expect(await page().getByRole('listitem').count()).toBeLessThan(6));
  await page().getByRole('searchbox').fill('');

  // 모두 열어도 오류가 없다. 예시에 적힌 파일이 없다는 것만 빼고
  for (const open = page().getByRole('button', { name: '모습 보기' }); (await open.count()) > 0; ) await open.first().click();
  await page().getByRole('group', { name: '삭제 제안 모습' }).locator('.bn-editor').waitFor();
  await page().getByRole('group', { name: '수식 블록 모습' }).locator('math, .katex').first().waitFor();
  await page().getByRole('group', { name: '다이어그램 모습' }).locator('svg').first().waitFor();
  await item('다이어그램').scrollIntoViewIfNeeded();
  await app.page.screenshot({ path: 'out/e2e/markdownSyntax-open.png' });
  const files = ['그림.png', '보고서.pdf', '영상.mp4', '소리.mp3'].map(encodeURIComponent);
  expect(app.errors.filter((error) => !files.some((file) => error.includes(file)))).toEqual([]);
});

it('묶어서 나간 앱에서는 목록에 없다', async () => {
  // 개발 중이라는 이름표가 없는 창은 나간 앱과 같다
  await app.page.evaluate(() => history.replaceState(null, '', location.pathname));
  await settings().getByRole('button', { name: '화면', exact: true }).click();
  await until(async () => expect(await settings().getByRole('button', { name: '문법 계약' }).count()).toBe(0));
});
