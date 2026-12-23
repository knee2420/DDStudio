import type { AnyExtension, JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { escapeText } from './escapeText';
import { splitFrontmatter } from './frontmatterSource';

/** Tiptap의 변환기에 원문 지키기를 더한 것. 편집기(DocumentMarkdown.ts)와 편집기 없는 변환(markdown.ts)이 함께 쓴다 */
export class DocumentMarkdownManager extends MarkdownManager {
  constructor(extensions: AnyExtension[]) {
    super({ extensions });
    this.instance.use({ tokenizer });
    // 변환기의 글자 처리는 <, >, *, _를 모두 바꿔 원본을 흔든다. 바꿀 자리가 없어서(private) 덮어쓴다
    (this as unknown as { encodeTextForMarkdown: typeof escapeText }).encodeTextForMarkdown = escapeText;
    // 서식을 글자에만 입히는 것도 덮어쓴다
    (this as unknown as { applyMarkToContent: typeof applyMark }).applyMarkToContent = applyMark;
  }

  override parse(markdown: string): JSONContent {
    const { frontmatter, body } = splitFrontmatter(markdown.replace(/\r\n?/g, '\n'));
    const { content } = super.parse(body);
    return {
      type: 'doc',
      ...(frontmatter && { attrs: { frontmatter } }),
      // 문서에는 블록이 하나는 있어야 한다
      content: content?.length ? content : [{ type: 'paragraph' }],
    };
  }

  override serialize(doc: JSONContent): string {
    const frontmatter: string = doc.attrs?.frontmatter ?? '';
    const body = withFinalNewline(super.serialize(this.atomsToText({ type: 'doc', content: doc.content ?? [] })));
    if (!frontmatter) return body;
    // 본문이 없으면 frontmatter 뒤의 빈 줄도 남기지 않는다
    return body ? withSeparator(frontmatter) + body : withFinalNewline(frontmatter);
  }

  /**
   * 변환기는 멘션, 수식처럼 글자가 아닌 것 앞에서 서식을 닫는다. `**굵은 $x$ 글**`이 흐트러지고 제안 표시도 빠진다.
   * 서식이 있는 것은 저장할 글자로 미리 바꿔서 둘레의 글자와 함께 감싸게 한다
   */
  private atomsToText(node: JSONContent): JSONContent {
    if (!node.content) return node;
    const content = node.content.map((child) => {
      if (child.type === 'text' || child.type === 'hardBreak' || child.content || !child.marks?.length) return this.atomsToText(child);
      return { type: 'text', text: this.renderNodes({ ...child, marks: undefined }, node), marks: child.marks, atom: child.type };
    });
    return { ...node, content };
  }
}

/** 멘션, 수식처럼 글자가 아닌 것에도 서식을 입힌다 */
const applyMark = (type: string, content: JSONContent[], attrs?: Record<string, unknown>): JSONContent[] =>
  content.map((node) =>
    node.content || node.type === 'hardBreak'
      ? { ...node, content: node.content && applyMark(type, node.content, attrs) }
      : { ...node, marks: [...(node.marks ?? []), { type, ...(attrs && { attrs }) }] },
  );

// Tiptap 변환기는 HTML을 버리거나 글자로 바꾸므로, 우리 토큰으로 바꿔 원문을 지킨다 (RawMarkdown.ts)
const tokenizer: Parameters<MarkdownManager['instance']['use']>[0]['tokenizer'] = {
  html(src) {
    const raw = this.rules.block.html.exec(src)?.[0];
    return raw ? token({ type: 'rawBlock', raw }) : false;
  },
  tag(src) {
    const raw = this.rules.inline.tag.exec(src)?.[0];
    if (!raw) return false;
    return /^<br\s*\/?>$/i.test(raw) ? token({ type: 'br', raw }) : token({ type: 'rawInline', raw, text: raw });
  },
  escape(src) {
    const match = this.rules.inline.escape.exec(src);
    return match ? token({ type: 'escaped', raw: match[0], text: match[1] }) : false;
  },
  // 한글은 조사가 바로 붙어서 `**"글자"**는`이 표준 규칙으로는 굵게가 되지 않는다. 그 경우만 받아 준다
  emStrong(src, _masked, before) {
    const match = /^(\*\*?)(?=[^\s*])([^*\n]*[^\s*])\1(?!\*)/.exec(src);
    if (!match) return false;
    const [raw, mark, inner] = match;
    const blocked =
      (/^[\p{P}\p{S}]/u.test(inner) && /\p{L}$/u.test(before ?? '')) ||
      (/[\p{P}\p{S}]$/u.test(inner) && /^\p{L}/u.test(src.slice(raw.length)));
    if (!blocked) return false;
    const type = mark === '**' ? 'strong' : 'em';
    return token({ type, raw, text: inner, tokens: this.lexer.inlineTokens(inner) });
  },
  // `1~3장, 4~5장`이 취소선이 되지 않게 물결 두 개만 취소선으로 읽는다
  del(src) {
    return src.startsWith('~~') ? false : undefined;
  },
};

/** marked는 자기 토큰만 타입으로 받는다 */
const token = (value: { type: string; raw: string; text?: string; tokens?: unknown[] }) => value as never;

const withSeparator = (frontmatter: string) => (frontmatter.endsWith('\n') ? frontmatter : `${frontmatter}\n\n`);

/**
 * 파일은 줄바꿈 하나로 끝난다.
 * 변환기는 마지막 줄바꿈을 지우고, 편집기는 문서 끝에 빈 문단(StarterKit의 TrailingNode)을 붙여
 * 빈 줄을 더 남긴다. 그래서 끝의 줄바꿈을 모두 걷고 하나만 붙인다.
 */
function withFinalNewline(markdown: string): string {
  const trimmed = markdown.replace(/\n+$/, '');
  return trimmed === '' ? '' : `${trimmed}\n`;
}
