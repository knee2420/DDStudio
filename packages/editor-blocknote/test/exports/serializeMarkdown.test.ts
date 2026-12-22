import type { JSONContent } from '@tiptap/core';
import { describe, expect, test } from 'vitest';
import { parseMarkdown, serializeMarkdown } from '../../src/index';
import { testHighlight } from './testHighlight';

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const text = (value: string, ...marks: string[]): JSONContent => ({
  type: 'text',
  text: value,
  marks: marks.map((type) => ({ type })),
});

describe('serializeMarkdown', () => {
  test('문서(JSON)를 Markdown으로 바꾼다', () => {
    const doc = { type: 'doc', content: [paragraph(text('굵게', 'bold'), text(' 그리고 '), text('기울임', 'italic'))] };
    expect(serializeMarkdown(doc)).toBe('**굵게** 그리고 *기울임*\n');
  });

  test('줄바꿈 하나로 끝난다. 블록의 상자는 빼고 쓴다', () => {
    const block = (...content: JSONContent[]): JSONContent => ({ type: 'blockContainer', attrs: { id: 'a' }, content });
    const doc = { type: 'doc', content: [{ type: 'blockGroup', content: [block(paragraph(text('본문')))] }] };
    expect(serializeMarkdown(doc)).toBe('본문\n');
  });

  test('빈 문서는 빈 글자가 된다', () => {
    expect(serializeMarkdown({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe('');
  });

  test('꽂은 확장의 표기로 쓴다', () => {
    const doc = { type: 'doc', content: [paragraph(text('강조', 'testHighlight'))] };
    expect(serializeMarkdown(doc, [testHighlight])).toBe('==강조==\n');
  });
});

// 폴더마다 있는 roundtrip.md를 하나씩 검사한다. 폴더를 추가하면 검사도 늘어난다.
const roundtrips = import.meta.glob<string>(['./*/roundtrip.md', '../features/*/roundtrip.md'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('왕복: 읽고 다시 쓰면 원본과 같다', () => {
  test.each(Object.entries(roundtrips))('%s', (_path, markdown) => {
    expect(serializeMarkdown(parseMarkdown(markdown))).toBe(markdown);
  });
});
