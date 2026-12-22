import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('제목 1~3', () => {
  test.each([1, 2, 3] as const)('문단을 제목 %i로 바꾼다', (level) => {
    expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'heading', props: { level } }))).toBe(`${'#'.repeat(level)} 글자\n`);
  });
});
