import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { openEditor } from '../../../../../test/openEditor';

const box = (container: HTMLElement) => container.querySelector('textarea');
const slow = { timeout: 15_000 };

test('도표를 그리고, 문법이 틀리면 그림을 둔 채 알린다', async () => {
  const opened = await openEditor('```mermaid\nflowchart LR\n  A[기획] --> B[출시]\n```\n');
  await expect.poll(() => opened.container.querySelector('.dd-diagram svg')?.textContent, slow).toContain('기획');
  await userEvent.click(opened.container.querySelector<HTMLElement>('.dd-diagram')!);
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('{Control>}{End}{/Control} --> [[[[');
  await expect.poll(() => opened.container.querySelector('.dd-source-error')?.textContent, slow).toBe('그릴 수 없는 도표입니다');
  expect(opened.container.querySelector('.dd-diagram svg')).not.toBeNull();
  // Mermaid가 그리려고 붙인 임시 요소를 남기지 않는다
  expect([...document.body.children].filter(({ id }) => id.includes('dd-diagram'))).toEqual([]);
  expect(opened.markdown()).toBe('```mermaid\nflowchart LR\n  A[기획] --> B[출시] --> [[\n```\n');
});

test('/도표와 ```mermaid로 넣는다', async () => {
  const opened = await openEditor('글\n');
  opened.cursorAfter('글');
  await userEvent.keyboard('{Enter}/도표{Enter}');
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('pie{Escape}');
  await userEvent.keyboard('```mermaid ');
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('gantt');
  await expect.poll(opened.markdown).toBe('글\n\n```mermaid\npie\n```\n\n```mermaid\ngantt\n```\n');
});

test('도표에 든 스크립트는 실행하지 않는다', async () => {
  const opened = await openEditor('```mermaid\n%%{init: {"securityLevel": "loose"}}%%\nflowchart LR\n  A["글자<img src=x onerror=\'window.hacked=1\'>"] --> B\n  click B href "javascript:window.hacked=1"\n```\n');
  await expect.poll(() => opened.container.querySelector('.dd-diagram svg'), slow).not.toBeNull();
  // 적은 글자로는 보이지만 요소나 속성이 되지 않는다
  const elements = [...opened.container.querySelectorAll('.dd-diagram svg, .dd-diagram svg *')];
  expect(elements.filter(({ localName }) => ['script', 'img', 'image'].includes(localName))).toEqual([]);
  expect(elements.flatMap(({ attributes }) => [...attributes]).filter(({ name, value }) => name.startsWith('on') || value.includes('javascript:'))).toEqual([]);
  expect('hacked' in window).toBe(false);
});

test('제안 모드에서는 닫을 때 한 번만 남긴다', async () => {
  const opened = await openEditor('```mermaid\npie\n```\n');
  opened.editor.commands.setSuggesting(true);
  await userEvent.click(opened.container.querySelector<HTMLElement>('.dd-source-result')!);
  await expect.poll(() => document.activeElement === box(opened.container)).toBe(true);
  await userEvent.keyboard('{End}  a{Escape}');
  const blocks = () => opened.editor.getJSON().content!.filter(({ type }) => type === 'diagram').map(({ attrs, marks }) => [attrs!.code, marks?.[0].type]);
  await expect.poll(blocks).toEqual([['pie', 'deletion'], ['pie  a', 'insertion']]);
});
