import { expect, onTestFinished, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { linkDocuments, participant } from '../../../dev/linkDocuments';
import { contribExtensions, createEditor, readMarkdown } from '../../../src/index';
import { openEditor } from '../../openEditor';

const notice = () => document.querySelector('.dd-notice');

test('화면 없는 에이전트가 고친 글과 커서가 화면에 보인다', async () => {
  const me = participant('나', '#1a7f3c');
  const other = participant('에이전트', '#6a00f5');
  const opened = await openEditor('하나\n', { collaboration: me });
  linkDocuments(me, other);
  const agent = createEditor({ markdown: '', extensions: contribExtensions(), collaboration: other });

  agent.chain().insertContentAt(5, ' 둘').setTextSelection(7).run();
  await expect.poll(opened.markdown).toBe('하나 둘\n');
  await expect.poll(() => opened.container.querySelector('.bn-collaboration-cursor__label')?.textContent).toBe('에이전트');

  opened.cursorAfter('둘');
  await userEvent.keyboard(' 셋');
  await expect.poll(() => agent.state.doc.textContent).toBe('하나 둘 셋');
  agent.destroy();
});

test('에이전트가 계속 쓰는 동안에도 글자를 고르면 메뉴가 뜬다', async () => {
  const me = participant('나', '#1a7f3c');
  const other = participant('에이전트', '#6a00f5');
  const opened = await openEditor('끝\n\n하나 둘\n', { collaboration: me });
  linkDocuments(me, other);
  const agent = createEditor({ markdown: '', extensions: contribExtensions(), collaboration: other });
  const typing = setInterval(() => agent.commands.insertContentAt(3, '.'), 30);
  onTestFinished(() => clearInterval(typing));

  await userEvent.dblClick(page.getByText('하나 둘'), { position: { x: 5, y: 10 } });
  await expect.element(page.getByRole('toolbar')).toBeVisible();
  await userEvent.click(page.getByRole('button', { name: '진하게' }));
  await expect.poll(opened.markdown).toMatch(/^\.+끝\n\n\*\*하나\*\* 둘\n$/);
});

test('모르는 블록이 있으면 알리고 멈춘다. 그 블록이 없어지면 다시 고친다', async () => {
  const me = participant('나', '#1a7f3c');
  const other = participant('새 버전', '#6a00f5');
  const markdown = '앞\n\n:::callout {type="note"}\n\n콜아웃\n\n:::\n\n뒤\n';
  const person = createEditor({ markdown, extensions: contribExtensions(), collaboration: other });
  linkDocuments(me, other);
  const onChange = vi.fn();
  const opened = await openEditor('', { collaboration: me, without: 'callout', onChange });
  await expect.poll(notice).not.toBeNull();
  opened.cursorAfter('앞');
  await userEvent.keyboard('!');
  expect(readMarkdown(person)).toBe(markdown);

  person.commands.insertContentAt(3, '맨 ');
  await expect.poll(() => opened.editor.state.doc.textContent).toBe('맨 앞뒤');
  expect(onChange).not.toHaveBeenCalled();

  person.commands.updateMarkdown('맨 앞\n\n뒤\n');
  await expect.poll(notice).toBeNull();
  // 다시 이은 뒤 한 박자 늦게 본문을 새로 그린다
  await new Promise((resolve) => setTimeout(resolve, 100));
  opened.cursorAfter('앞');
  await userEvent.keyboard('!');
  await expect.poll(() => readMarkdown(person)).toBe('맨 앞!\n\n뒤\n');
  expect(onChange).toHaveBeenLastCalledWith('맨 앞!\n\n뒤\n');
  person.destroy();
});
