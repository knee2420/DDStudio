import { expect, onTestFinished, test } from 'vitest';
import { contribExtensions, createEditor, getMarkers, readMarkdown } from '../../../../../src/index';
import demo from './demo';

test('라이브 데모의 Marker가 모두 자리를 찾고, 파일은 그대로다', () => {
  const editor = createEditor({ markdown: demo.markdown, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  demo.onReady!(editor);
  expect(getMarkers(editor).map(({ kind }) => kind)).toEqual(Array(1).fill('highlight'));
  expect(readMarkdown(editor)).toBe(demo.markdown);
});
