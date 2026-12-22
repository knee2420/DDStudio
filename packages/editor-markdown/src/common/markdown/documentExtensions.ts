import type { AnyExtension } from '@tiptap/core';
import StarterKit, { type StarterKitOptions } from '@tiptap/starter-kit';
import { BlockBackspace } from '../blockBackspace';
import { FrontmatterSource } from './frontmatterSource';
import { Escape, LinkDefinition, RawBlock, RawInline } from './RawMarkdown';
import { HardBreak, Heading, Link, ListItem, Paragraph, Underline } from './textBlocks';

/** 문서를 이루는 바탕 확장. 편집기와 Markdown 변환이 함께 쓴다. extra는 여기에 이어 붙일 확장이다 */
export function documentExtensions(extra: AnyExtension[], options: Partial<StarterKitOptions> = {}): AnyExtension[] {
  const replaced = (name: string) => extra.some((extension) => extension.name === name);
  return [
    StarterKit.configure({
      // 저장 표기를 고친 우리 확장으로 바꾼다 (textBlocks.ts)
      paragraph: false,
      heading: false,
      hardBreak: false,
      underline: false,
      link: false,
      listItem: false,
      // contrib가 같은 이름으로 넣으면 그쪽을 쓴다
      ...(replaced('codeBlock') && { codeBlock: false }),
      ...options,
    }),
    Paragraph,
    Heading,
    HardBreak,
    Underline,
    Link,
    ListItem,
    RawBlock,
    RawInline,
    LinkDefinition,
    Escape,
    FrontmatterSource,
    BlockBackspace,
  ];
}
