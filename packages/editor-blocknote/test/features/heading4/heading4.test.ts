import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('제목 4', () => {
  test('문단을 제목 4로 바꾼다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.updateBlock(editor.document[0], { type: 'heading', props: { level: 4 } }))).toBe('#### 글자\n');
  });
});
