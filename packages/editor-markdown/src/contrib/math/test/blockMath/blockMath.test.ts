import { expect, test } from 'vitest';
import { editMarkdown } from '../../../../../test/editMarkdown';
import { contribExtensions, parseMarkdown, serializeMarkdown } from '../../../../index';

const extensions = contribExtensions();

test('화면 없이 수식을 넣고 고친다', () => {
  const markdown = editMarkdown('글\n', (editor) => editor.commands.insertBlockMath({ latex: 'x', pos: 3 }));
  expect(markdown).toBe('글\n\n$$\nx\n$$\n');
  expect(editMarkdown('$$x$$\n', (editor) => editor.commands.updateBlockMath({ latex: 'y^2', pos: 0 }))).toBe('$$y^2$$\n');
});

test('비어 있어도, 안에 $$가 있어도 다시 열면 수식 블록 하나다', () => {
  for (const latex of ['', '\\text{$a$}\n$$\nb', 'x$$']) {
    const markdown = serializeMarkdown({ type: 'doc', content: [{ type: 'blockMath', attrs: { latex } }] }, extensions);
    expect(parseMarkdown(markdown, extensions).content!.map(({ type }) => type)).toEqual(['blockMath']);
    expect(serializeMarkdown(parseMarkdown(markdown, extensions), extensions)).toBe(markdown);
  }
});
