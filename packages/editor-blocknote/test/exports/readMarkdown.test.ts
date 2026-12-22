import { expect, onTestFinished, test } from 'vitest';
import { contribExtensions, createEditor, readMarkdown, type DocumentTarget } from '../../src/index';

const MARKDOWN = '---\ntitle: 가\n---\n\n## 하나\n\n글 **굵게** 끝\n\n## 둘\n\n```js\nconst a = 1;\n```\n';

function read(target?: DocumentTarget) {
  const editor = createEditor({ markdown: MARKDOWN, extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  return readMarkdown(editor, target);
}

test('문서 전체, 제목 아래, 인용문을 Markdown으로 읽는다', () => {
  expect(read()).toBe(MARKDOWN);
  expect(read({ heading: '하나' })).toBe('## 하나\n\n글 **굵게** 끝\n');
  expect(read({ quote: '굵게 끝' })).toBe('**굵게** 끝');
  expect(read({ quote: 'a = 1' })).toBe('a = 1');
});

test('없거나 여럿이면 null', () => {
  expect(read({ heading: '셋' })).toBeNull();
  expect(read({ quote: ' ' })).toBeNull();
});

test('노드 이름으로 가리킨 블록을 읽고 바꾼다', () => {
  const editor = createEditor({ markdown: '글\n\n- 하나\n- 둘\n', extensions: contribExtensions() });
  onTestFinished(() => editor.destroy());
  expect(readMarkdown(editor, { node: 'bulletListItem', quote: '둘' })).toBe('- 둘\n');
  editor.commands.replaceMarkdown({ at: { node: 'bulletListItem', quote: '둘' }, markdown: '1. 셋\n' });
  expect(readMarkdown(editor)).toBe('글\n\n- 하나\n\n1. 셋\n');
});
