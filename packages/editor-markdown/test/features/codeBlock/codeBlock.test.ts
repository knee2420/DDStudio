import { describe, expect, test } from 'vitest';
import { editMarkdown } from '../../editMarkdown';

describe('코드 블록', () => {
  test('문단을 언어가 있는 코드 블록으로 바꾼다', () => {
    expect(editMarkdown('const a = 1;\n', (editor) => editor.chain().setCodeBlock({ language: 'ts' }).run())).toBe('```ts\nconst a = 1;\n```\n');
  });
});
