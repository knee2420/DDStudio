import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { DRAWN } from '../../src/base/browser/dom';
import { plainOf, plainOfSource } from '../../src/editor/common/anchors';
import { ensureMarkdownEngine } from '../../src/editor/common/markdownEngine';
import { launchApp, type RunningApp } from './app';

// 마킹과 댓글은 파일에서 읽은 「보이는 글」과 화면의 글을 맞대어 자리를 찾는다. 표기 하나라도 다르게 읽으면 그 뒤가 어긋난다
const PLACES = [
  '10. 열째\n11. 열한째\n    - 안 [[문서]]',
  '> 인용 하나\n> 둘 #여행\n>\n> - 목록',
  '- [x] 끝난 일 `코드`\n  - [ ] 딸린 일 [@ id="hong"]',
  '| 가 | 나 |\n| --- | --- |\n| a \\| b | [글](주소.md) |',
  'A &amp; B \\#글 <b>굵게</b> 줄  \n다음 줄',
];
let app: RunningApp;
let sections: [name: string, markdown: string][];
beforeAll(async () => {
  const { syntax } = await ensureMarkdownEngine();
  sections = [
    ...syntax.filter(({ name }) => name !== 'properties').flatMap(({ name, example, alternates = [] }) => [example, ...alternates].map((markdown): [string, string] => [name, markdown])),
    ...PLACES.map((markdown): [string, string] => ['자리', markdown]),
  ];
  const all = sections.map(([, markdown], index) => `구역${index}시작\n\n${markdown}\n`).join('\n');
  app = await launchApp({ '모두.md': `---\n상태: 초안\n---\n\n${all}\n마지막 글\n`, '문서.md': '# 제목\n\n글\n' });
});
afterAll(() => app?.close());
afterEach(async ({ task }) => void (task.result?.state === 'fail' && (await app.page.screenshot({ path: 'out/e2e/failed-shown-text.png' }))));

it('모든 표기에서 화면에 보이는 글과 파일에서 읽은 글이 같다', async () => {
  await app.page.getByRole('treeitem', { name: /모두/ }).click();
  const editor = app.page.locator('.bn-editor').first();
  await editor.getByText('마지막 글').waitFor();
  const shown = await editor.evaluate((root, drawn) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ALL, (node) => (node instanceof Text ? NodeFilter.FILTER_ACCEPT : node instanceof Element && node.matches(drawn) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP));
    let text = '';
    while (walker.nextNode()) text += (walker.currentNode as Text).data;
    return text;
  }, DRAWN);
  const source = readFileSync(`${app.vault}/모두.md`, 'utf8');
  const cut = (text: string) => text.split(/구역\d+시작/).slice(1);
  const [screen, file] = [cut(plainOf(shown).text), cut(plainOfSource('모두.md', source).text)];
  const pairs = sections.map(([name, markdown], index) => ({ name, markdown, screen: screen[index], file: file[index] }));
  // 책갈피 카드는 파일에 주소를 먼저 적고 화면에는 제목을 먼저 보인다. 글은 같고 차례만 다르다
  const letters = (text = '') => [...text].sort().join('');
  expect(pairs.filter(({ name, screen, file }) => (name === 'bookmark' ? letters(screen) !== letters(file) : screen !== file))).toEqual([]);
});
