import type { AnyExtension } from '@tiptap/core';
import StarterKit, { type StarterKitOptions } from '@tiptap/starter-kit';
import { BlockBackspace } from '../blockBackspace';
import { BlockDelete } from '../blockDelete';
import { BulletList, ListItem } from '../BulletList';
import { Heading } from '../Heading';
import { FrontmatterSource } from './frontmatterSource';
import { Escape, LinkDefinition, RawBlock, RawInline } from './RawMarkdown';
import { HardBreak, Link, Paragraph, Underline } from './textBlocks';

/** 문서를 이루는 바탕 확장. 편집기와 Markdown 변환이 함께 쓴다. extra는 여기에 이어 붙일 확장이다 */
export function documentExtensions(extra: AnyExtension[], options: Partial<StarterKitOptions> = {}): AnyExtension[] {
  const replaced = (name: string) => extra.some((extension) => extension.name === name);
  return [
    // 엔진이 목록을 채워 넣을 때 먼저 등록한 목록을 쓴다. 번호 목록보다 앞에 둔다
    BulletList,
    StarterKit.configure({
      // 아래의 우리 확장으로 바꾼다
      paragraph: false,
      heading: false,
      hardBreak: false,
      underline: false,
      link: false,
      bulletList: false,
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
    BlockDelete,
  ];
}
