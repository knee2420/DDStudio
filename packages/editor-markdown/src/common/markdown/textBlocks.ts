import { HardBreak as TiptapHardBreak } from '@tiptap/extension-hard-break';
import { Heading as TiptapHeading } from '@tiptap/extension-heading';
import { Link as TiptapLink } from '@tiptap/extension-link';
import { ListItem as TiptapListItem } from '@tiptap/extension-list';
import { Paragraph as TiptapParagraph } from '@tiptap/extension-paragraph';
import { Underline as TiptapUnderline } from '@tiptap/extension-underline';
import { escapeLineStarts, linkForm } from './escapeText';

/** StarterKit의 확장 가운데 저장 표기를 고쳐 쓰는 것 */

export const Paragraph = TiptapParagraph.extend({
  // 엔진은 이미지 하나뿐인 문단을 풀어 버린다. 이미지는 문장 안에 들어가므로 문단으로 둔다
  parseMarkdown(token, helpers) {
    return token.tokens?.length === 1 && token.tokens[0].type === 'image'
      ? helpers.createNode('paragraph', undefined, helpers.parseInline(token.tokens))
      : this.parent!(token, helpers);
  },
  renderMarkdown(node, helpers, context) {
    const markdown = escapeLineStarts(this.parent!(node, helpers, context));
    // 목록 항목의 첫 글자가 `[ ] `이면 할 일이 된다
    return context.parentType === 'listItem' && context.index === 0
      ? markdown.replace(/^\[(?=[ xX]\]\s)/, '\\[')
      : markdown;
  },
});

export const Heading = TiptapHeading.extend({
  // `# C #`의 마지막 #은 닫는 표기로 읽혀 사라진다
  renderMarkdown(node, helpers, context) {
    return this.parent!(node, helpers, context).replace(/(\s)(#+)$/, '$1\\$2');
  },
});

export const HardBreak = TiptapHardBreak.extend({
  addAttributes: () => ({ source: { default: '  \n', rendered: false } }),
  parseMarkdown: (token) => ({ type: 'hardBreak', attrs: { source: token.raw } }),
  // 제목은 한 줄이어야 해서 <br>로 쓴다
  renderMarkdown: (node, _helpers, context) =>
    context.parentType === 'heading' ? '<br>' : (node.attrs?.source ?? '  \n'),
});

const EMBEDS = ['youtube', 'video', 'audio', 'pdf', 'bookmark', 'embed', 'documentEmbed', 'syncedBlock'];

export const ListItem = TiptapListItem.extend({
  // 엔진은 항목이 글로 시작하지 않으면 빈 문단을 앞에 넣는다. `- :::pdf {…} :::`를 한 줄로 되돌려 쓴다
  renderMarkdown(node, helpers, context) {
    const [first, second] = node.content ?? [];
    const padded = first?.type === 'paragraph' && !first.content?.length && EMBEDS.includes(second?.type ?? '');
    return this.parent!(padded ? { ...node, content: node.content!.slice(1) } : node, helpers, context);
  },
});

export const Underline = TiptapUnderline.extend({
  markdownTokenName: 'underline',
  markdownTokenizer: {
    name: 'underline',
    level: 'inline',
    start: (src) => src.indexOf('<u>'),
    tokenize: (src, _tokens, lexer) => {
      const match = /^<u>([\s\S]+?)<\/u>/.exec(src);
      return match ? { type: 'underline', raw: match[0], tokens: lexer.inlineTokens(match[1]) } : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('underline', helpers.parseInline(token.tokens ?? [])),
  renderMarkdown: (node, helpers) => `<u>${helpers.renderChildren(node)}</u>`,
});

export const Link = TiptapLink.extend({
  addAttributes() {
    // 원본이 주소만 있었는지(bare), `[글자][이름]`이었는지(reference). 저장할 때 같은 모양으로 쓴다
    return { ...this.parent?.(), bare: { default: false, rendered: false }, reference: { default: null, rendered: false } };
  },
  parseMarkdown: (token, helpers) =>
    helpers.applyMark('link', helpers.parseInline(token.tokens ?? []), {
      href: token.href,
      title: token.title || null,
      bare: token.raw === token.text,
      reference: /\]\[([^\]]+)\]$/.exec(token.raw ?? '')?.[1] ?? null,
    }),
  renderMarkdown(node, helpers, context) {
    const text = helpers.renderChildren(node);
    const form = linkForm(node.attrs, String(context.meta?.markText ?? ''));
    if (form === 'bare') return text;
    if (form === 'angle') return `<${text}>`;
    if (node.attrs?.reference) return `[${text}][${node.attrs.reference}]`;
    return this.parent!(node, helpers, context);
  },
});
