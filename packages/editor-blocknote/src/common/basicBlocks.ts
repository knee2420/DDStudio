import {
  createBulletListItemBlockSpec,
  createCodeBlockSpec,
  createDividerBlockSpec,
  createFileBlockSpec,
  createHeadingBlockSpec,
  createNumberedListItemBlockSpec,
  createParagraphBlockSpec,
  createQuoteBlockSpec,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core';
import type { JSONContent } from '@tiptap/core';
import type { Contribution } from './DocumentEditor';
import { LISTS, paragraph } from './markdown/BlockConverter';
import type { BlockShape, Reading, Writing } from './markdown/blockShape';
import { escape, rawBlock, rawInline } from './rawBlocks';

const { bold, italic, underline, strike, code } = defaultStyleSpecs;

/** 바탕 블록과 서식 (BlockNote의 기본 블록). 기능(contrib)은 여기에 더해진다 */
export const basicBlocks: Contribution = {
  name: 'basicBlocks',
  blocks: {
    // 어느 파일이든 받는다. 뒤에 오는 이미지, PDF 등이 자기 파일을 먼저 가져가므로 맨 앞에 둔다
    file: createFileBlockSpec(),
    paragraph: createParagraphBlockSpec(),
    heading: createHeadingBlockSpec({ allowToggleHeadings: false }),
    quote: createQuoteBlockSpec(),
    bulletListItem: createBulletListItemBlockSpec(),
    numberedListItem: createNumberedListItemBlockSpec(),
    codeBlock: createCodeBlockSpec({ defaultLanguage: '' }),
    divider: createDividerBlockSpec(),
    rawBlock,
  },
  inlineContents: defaultInlineContentSpecs,
  styles: { bold, italic, underline, strike, code, rawInline, escape },
  storageRules: {
    read: {
      blockquote: ({ content }, to) => [{ type: 'quote', ...to.body(content) }],
      bulletList: ({ content }, to) => readItems('bulletListItem', content, to),
      orderedList: ({ attrs, content }, to) => {
        const [first, ...rest] = readItems('numberedListItem', content, to);
        // 시작 번호와 번호 모양은 첫 항목이 들고 있는다
        return first ? [{ ...first, props: { start: attrs?.start, listType: attrs?.type } }, ...rest] : [];
      },
      horizontalRule: () => [{ type: 'divider' }],
    },
    write: {
      quote: (block, to) => ({ type: 'blockquote', content: to.body(block) }),
      bulletListItem: (block, to) => writeItem('bulletList', block, to),
      numberedListItem: (block, to) => writeItem('orderedList', block, to, { start: block.props?.start, type: block.props?.listType }),
      divider: () => ({ type: 'horizontalRule' }),
      // 파일은 링크로 저장한다. 다시 열면 링크로 보인다
      file: ({ props: { url, name } = {} }) => paragraph(url ? [{ type: 'text', text: String(name || url), marks: [{ type: 'link', attrs: { href: url } }] }] : []),
    },
  },
};

const readItems = (type: string, items: JSONContent[] = [], to: Reading): BlockShape[] => items.map(({ content }) => ({ type, ...to.body(content) }));

const writeItem = (type: string, block: BlockShape, to: Writing, attrs?: Record<string, unknown>): JSONContent => ({
  type,
  attrs,
  content: [{ type: 'listItem', content: itemBody(block, to) }],
});

/** 목록 항목의 내용. 글 없이 하위 목록만 있으면 빈 글을 적어야 두 항목이 한 줄에 겹치지 않는다 */
export function itemBody(block: BlockShape, to: Writing): JSONContent[] {
  const body = to.body(block);
  return LISTS.includes(body[0].type!) ? [paragraph([]), ...body] : body;
}
