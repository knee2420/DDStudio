import type { JSONContent } from '@tiptap/core';
import type { BlockConverter } from './BlockConverter';
import type { DocumentMarkdownManager } from './DocumentMarkdownManager';

/**
 * Markdown과 편집기 문서를 서로 옮긴다. 두 걸음이다.
 * Markdown ↔ 저장 모양(Tiptap의 변환기) ↔ 편집기 문서(BlockConverter)
 */
export class DocumentMarkdown {
  constructor(
    private readonly manager: DocumentMarkdownManager,
    private readonly converter: BlockConverter,
  ) {}

  /** Markdown → 편집기 문서(JSON) */
  parse(markdown: string): JSONContent {
    return this.converter.read(this.manager.parse(markdown));
  }

  /** 편집기 문서(JSON) → Markdown */
  serialize({ attrs, content = [] }: JSONContent): string {
    return this.manager.serialize({ type: 'doc', attrs, content: this.converter.write(content) });
  }

  /** 글의 한 부분 → Markdown */
  serializeInline(content: JSONContent[]): string {
    const inline = content.map((node) => this.converter.writeInline(node));
    return this.manager.serialize({ type: 'doc', content: [{ type: 'paragraph', content: inline }] }).trimEnd();
  }

  /** Markdown을 최상위 블록의 원문으로 나눈다. 이어 붙이면 원본과 같다 */
  split(markdown: string) {
    return this.manager.instance.lexer(markdown);
  }

  /** 문장 하나를 토큰으로 나눈다. links는 문서에 적힌 링크 정의(`[이름]: 주소`)다 */
  splitInline(text: string, links: Record<string, { href: string; title: string }> = {}) {
    const { instance } = this.manager;
    const lexer = new instance.Lexer(instance.defaults);
    lexer.tokens.links = links;
    return lexer.inlineTokens(text);
  }
}
