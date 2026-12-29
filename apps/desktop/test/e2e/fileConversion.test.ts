import { DOCX_WITH_PICTURE as DOCX, PICTURE } from 'document-parsers/samples';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { callHost, launchApp, until, type RunningApp } from './app';

// 파일을 문서로 바꿔 가져오기. 읽기는 일꾼이 하고, 유료부터 된다
const FILES = { '폴더/보고서.docx': DOCX, '폴더/웹.html': '<!DOCTYPE html><meta charset="utf-8"><title>웹</title><p>하나<br>둘<p>셋<ul><li>넷<li>다섯</ul>', '깨진.docx': 'zip이 아님', '글.md': '# 글\n' };
let app: RunningApp;
let free: RunningApp;
beforeAll(async () => {
  app = await launchApp(FILES, { plan: 'basic' });
  free = await launchApp(FILES, { plan: 'free' });
});
afterAll(() => Promise.all([app?.close(), free?.close()]));
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-fileConversion.png' }))));
const item = (running: RunningApp, name: string) => running.page.locator('.app-explorer').getByRole('treeitem', { name: new RegExp(`^${name}`) }).first();
const choose = async (running: RunningApp, name: string) => {
  await item(running, name).click({ button: 'right' });
  const entry = running.page.getByRole('menuitem', { name: /문서로 변환해 가져오기/ });
  await entry.waitFor();
  const label = await entry.innerText();
  await entry.click();
  return label;
};
const read = (name: string) => readFileSync(join(app.vault, name), 'utf8');

it('워드: 그림이 제자리에 놓인 문서가 열리고, 원래 파일은 그대로다', async () => {
  await item(app, '폴더').click();
  expect(await choose(app, '보고서\\.docx')).toBe('문서로 변환해 가져오기');
  await until(() => expect(read('폴더/보고서.md')).toBe('# 보고서\n\n앞 문단\n\n![](<폴더/점 하나.png>)\n\n뒤 문단\n'));
  expect(readFileSync(join(app.vault, '폴더/점 하나.png')).equals(PICTURE)).toBe(true);
  expect(readFileSync(join(app.vault, '폴더/보고서.docx')).equals(DOCX)).toBe(true);
  const image = app.page.locator('.app-block-editor:visible img').first();
  await until(async () => expect(await image.evaluate((element) => (element as unknown as { naturalWidth: number }).naturalWidth)).toBe(1));
  await app.page.screenshot({ path: 'out/e2e/converted-docx.png' });
});
it('같은 것을 또 바꾸면 앞의 문서를 덮지 않는다', async () => {
  await choose(app, '보고서\\.docx');
  await until(() => expect(existsSync(join(app.vault, '폴더/보고서 2.md'))).toBe(true));
  expect(readdirSync(join(app.vault, '폴더')).filter((name) => name.endsWith('.png'))).toEqual(['점 하나.png']);
});
it('웹 문서: 닫지 않은 태그 뒤의 글도 모두 남는다', async () => {
  await choose(app, '웹\\.html');
  await until(() => expect(read('폴더/웹.md')).toBe('# 웹\n\n하나\\\n둘\n\n셋\n\n- 넷\n- 다섯\n'));
});
it('깨진 파일은 까닭을 알리고 아무것도 남기지 않는다', async () => {
  await choose(app, '깨진\\.docx');
  await app.page.getByText('파일이 깨졌습니다').first().waitFor();
  expect(existsSync(join(app.vault, '깨진.md'))).toBe(false);
  expect(app.errors).toEqual([]);
});
it('무료: 메뉴에 잠긴 것이 보이고, 누르면 요금제를 안내하고, 본체에 바로 물어도 막는다', async () => {
  await item(free, '폴더').click();
  expect(await choose(free, '보고서\\.docx')).toContain('요금제에 없음');
  await free.page.locator('.app-upgrade').waitFor();
  await free.page.screenshot({ path: 'out/e2e/convert-locked.png' });
  await expect(callHost(free.page, 'workbench.files.convert', { uri: '폴더/보고서.docx', folder: null })).rejects.toThrow(/베이직부터/);
  expect(existsSync(join(free.vault, '폴더/보고서.md'))).toBe(false);
});
