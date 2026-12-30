import { NodeSelection } from '@tiptap/pm/state';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { sampleServices } from '../../../../../dev/sampleServices';
import { openEditor } from '../../../../../test/openEditor';

test('제목 아래만 보여 주고, 원본이 바뀌면 따라 바뀐다', async () => {
  const opened = await openEditor(':::documentEmbed {target="여행 계획" heading="준비물"} :::\n');
  await expect.element(page.getByText('충전기')).toBeVisible();
  expect(opened.container.textContent).not.toContain('둘째 날');
  await opened.services.writeDocument!('여행 계획', '## 준비물\n\n- 우산\n');
  await expect.element(page.getByText('우산')).toBeVisible();
});

test('서로를 넣은 문서도 끝없이 열리지 않는다', async () => {
  const services = sampleServices();
  services.documents.set('가', '가 내용\n\n:::documentEmbed {target="나"} :::\n');
  services.documents.set('나', '나 내용\n\n:::documentEmbed {target="가"} :::\n');
  const opened = await openEditor(':::documentEmbed {target="가"} :::\n', { services });
  await expect.element(page.getByText('나 내용').first()).toBeVisible();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(opened.container.querySelectorAll('.dd-document-embed').length).toBeLessThanOrEqual(3);
});

test('빈 줄에서 ![[를 치고 고르면 문서가 들어간다', async () => {
  const opened = await openEditor('');
  opened.editor.commands.focus();
  await userEvent.keyboard('![[[[인물');
  await expect.element(page.getByRole('option', { name: /인물 소개/ })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  await expect.poll(opened.markdown).toBe(':::documentEmbed {target="인물 소개"} :::\n');
});

test('넣은 문서의 글을 누르고 쳐도 블록이 골라지거나 바깥 글이 바뀌지 않는다. 복사도 바깥 편집기가 끼어들지 않는다', async () => {
  const given = '바깥 글\n\n:::documentEmbed {target="여행 계획" heading="준비물"} :::\n';
  const opened = await openEditor(given);
  const inside = page.getByText('충전기');
  await expect.element(inside).toBeVisible();
  opened.cursorAfter('바깥 글');
  await userEvent.dblClick(inside);
  expect(window.getSelection()!.toString().trim()).toBe('충전기');
  expect(opened.editor.state.selection instanceof NodeSelection).toBe(false);
  const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
  opened.editor.setTextCursorPosition(opened.editor.document[0]!, 'start');
  await userEvent.dblClick(inside);
  inside.element().dispatchEvent(copy);
  expect(copy.clipboardData!.getData('text/plain')).not.toContain('바깥');
  await userEvent.keyboard('{Backspace}{Delete}가x');
  expect(opened.markdown()).toBe(given);
});
