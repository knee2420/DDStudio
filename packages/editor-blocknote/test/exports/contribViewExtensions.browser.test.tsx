import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { contribExtensions } from '../../src/index';
import { contribViewExtensions } from '../../src/react';
import { sampleServices } from '../../dev/sampleServices';
import { openEditor } from '../openEditor';

test('contribExtensions의 기능 뒤에 같은 이름의 화면이 온다', () => {
  const names = contribViewExtensions().map(({ name }) => name);
  const common = contribExtensions().map(({ name }) => name);
  expect(names.slice(0, common.length)).toEqual(common);
  expect(common).toEqual(expect.arrayContaining(names));
});

test('넣어 준 앱의 기능을 쓴다', async () => {
  const openDocument = vi.fn();
  await openEditor('[wikilink target="여행 계획"]\n', { services: { ...sampleServices(), openDocument } });
  await userEvent.click(page.getByText('여행 계획'));
  expect(openDocument).toHaveBeenCalledWith(expect.objectContaining({ target: '여행 계획' }));
});

test('언어를 고르면 메뉴의 글자가 바뀐다', async () => {
  const opened = await openEditor('', { services: { ...sampleServices(), language: 'en' } });
  opened.editor.commands.focus();
  await userEvent.keyboard('/');
  await expect.element(page.getByRole('option', { name: /^Heading 1/ })).toBeVisible();
});
