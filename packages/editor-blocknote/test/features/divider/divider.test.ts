import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('구분선', () => {
  test('커서 자리에 구분선을 넣는다', () => {
    expect(editMarkdown('글자\n', (editor) => editor.insertBlocks([{ type: 'divider' }], editor.document[0], 'after'))).toBe('글자\n\n---\n');
  });
});
