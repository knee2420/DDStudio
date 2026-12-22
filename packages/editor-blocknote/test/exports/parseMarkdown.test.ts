import { describe, expect, test } from 'vitest';
import { parseMarkdown } from '../../src/index';
import { testHighlight } from './testHighlight';

describe('parseMarkdown', () => {
  test('Markdown을 문서(JSON)로 바꾼다', () => {
    expect(parseMarkdown('## 제목\n\n**굵게**\n')).toMatchObject({
      type: 'doc',
      content: [
        {
          type: 'blockGroup',
          content: [
            { type: 'blockContainer', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '제목' }] }] },
            { type: 'blockContainer', content: [{ type: 'paragraph', content: [{ type: 'text', text: '굵게', marks: [{ type: 'bold' }] }] }] },
          ],
        },
      ],
    });
  });

  test('꽂은 확장의 표기를 읽는다. 꽂지 않으면 글자 그대로 둔다', () => {
    const textOf = (doc: ReturnType<typeof parseMarkdown>) => doc.content?.[0]?.content?.[0]?.content?.[0]?.content;

    expect(textOf(parseMarkdown('==강조==\n', [testHighlight]))).toEqual([
      { type: 'text', text: '강조', marks: [{ type: 'testHighlight' }] },
    ]);
    expect(textOf(parseMarkdown('==강조==\n'))).toEqual([{ type: 'text', text: '==강조==' }]);
  });
});
