import { expect, onTestFinished, test } from 'vitest';
import { contribExtensions, createEditor, getProperties } from '../../src/index';

const open = (markdown: string) => {
  const editor = createEditor({ markdown, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  return editor;
};

test('편집기 문서의 속성을 읽는다', () => {
  expect(getProperties(open('---\ntitle: 가\ntags: [나]\n---\n\n글\n'))).toEqual({ title: '가', tags: ['나'] });
  expect(getProperties(open('글\n'))).toBeNull();
});
