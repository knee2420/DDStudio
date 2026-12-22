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
