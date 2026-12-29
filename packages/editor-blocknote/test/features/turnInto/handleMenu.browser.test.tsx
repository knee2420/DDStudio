import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { openEditor } from '../../openEditor';

/** 블록의 `⋮⋮` 메뉴에서 바꾼다 */
async function turnInto(quote: string, name: string) {
  await userEvent.hover(page.getByText(quote, { exact: true }));
  await userEvent.click(page.getByRole('button', { name: '블록 메뉴 열기' }));
  await userEvent.click(page.getByRole('menuitem', { name: '다른 블록으로' }));
  await userEvent.click(page.getByRole('menuitem', { name, exact: true }).or(page.getByRole('menuitemcheckbox', { name, exact: true })));
}
const column = (text = '') => `:::column\n\n${text}${text && '\n\n'}:::`;

test.each([
  ['코드 블록', '```\n글자\n```\n\n끝\n'],
  ['수식', '$$\n글자\n$$\n\n끝\n'],
  ['제목4', '#### 글자\n\n끝\n'],
])('%s', async (name, expected) => {
  const opened = await openEditor('글자\n\n끝\n');
  await turnInto('글자', name);
  await expect.poll(opened.markdown).toBe(expected);
});

test.each([2, 3, 4, 5])('열 %d개: 글은 첫 열에 남고 서식도 그대로다', async (count) => {
  const opened = await openEditor('**글자**\n\n끝\n');
  await turnInto('글자', `열 ${count}개`);
  await expect.poll(() => opened.editor.document[0].children.length).toBe(count);
  expect(opened.markdown().replace(/\n{3,}/g, '\n\n')).toBe(`:::columns\n\n${[column('**글자**'), ...Array.from({ length: count - 1 }, () => column())].join('\n\n')}\n\n:::\n\n끝\n`);
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.poll(opened.markdown).toBe('**글자**\n\n끝\n');
});

test('동기화 블록: 고른 블록만 감싼다', async () => {
  const opened = await openEditor('글자\n\n끝\n');
  await turnInto('글자', '동기화 블록');
  await expect.poll(opened.markdown).toMatch(/^:::syncedSource \{#\w+\}\n\n글자\n\n:::\n\n끝\n$/);
});

test('새 문서로: 딸린 것이 새 문서로 가고 링크가 남는다', async () => {
  const opened = await openEditor('- 글자\n  - 안\n\n끝\n');
  await turnInto('글자', '새 문서로');
  await expect.poll(opened.markdown).toBe('[wikilink target="글자"]\n\n끝\n');
  expect(opened.services.documents.get('글자')).toBe('- 안\n');
});

test('새 문서로: 서식이 있는 글은 문서에도 남긴다', async () => {
  const opened = await openEditor('**글자**\n\n끝\n');
  await turnInto('글자', '새 문서로');
  await expect.poll(() => opened.services.documents.get('글자')).toBe('**글자**\n');
});

test('그림은 감싸는 일만 할 수 있다', async () => {
  const opened = await openEditor('![그림](그림.png)\n\n끝\n');
  await userEvent.hover(opened.container.querySelector('img')!);
  await userEvent.click(page.getByRole('button', { name: '블록 메뉴 열기' }));
  await userEvent.click(page.getByRole('menuitem', { name: '다른 블록으로' }));
  await expect.element(page.getByRole('menuitem', { name: '열 2개' })).toBeVisible();
  expect(page.getByRole('menuitem', { name: '제목1' }).elements()).toHaveLength(0);
  await userEvent.click(page.getByRole('menuitem', { name: '열 2개' }));
  await expect.poll(opened.markdown).toContain(':::column\n\n![그림](그림.png)\n\n:::');
});
