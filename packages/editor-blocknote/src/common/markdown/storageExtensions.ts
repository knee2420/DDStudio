import type { AnyExtension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Escape, LinkDefinition, RawBlock, RawInline } from './RawMarkdown';
import { HardBreak, Heading, Link, Paragraph, Underline } from './textBlocks';

/**
 * 저장 표기의 바탕. Tiptap 확장에서 이름과 Markdown 규칙만 쓰고, 편집기에는 넣지 않는다.
 * extra는 기능들이 더하는 표기다
 */
export function storageExtensions(extra: AnyExtension[]): AnyExtension[] {
  return [
    StarterKit.configure({
      // 아래의 우리 규칙으로 바꾼다
      paragraph: false,
      heading: false,
      hardBreak: false,
      underline: false,
      link: false,
      // contrib가 같은 이름으로 넣으면 그쪽을 쓴다
      ...(extra.some(({ name }) => name === 'codeBlock') && { codeBlock: false }),
    }),
    Paragraph,
    Heading,
    HardBreak,
    Underline,
    Link,
    RawBlock,
    RawInline,
    LinkDefinition,
    Escape,
    ...extra,
  ];
}
