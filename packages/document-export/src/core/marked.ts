import { Marked, type Tokens } from 'marked';

export interface HighlightToken extends Tokens.Generic {
  type: 'highlight';
}
export interface MathToken extends Tokens.Generic {
  type: 'math';
  text: string;
  isBlock: boolean;
}
/** GitHub의 Markdown에 형광펜 `==글==`과 수식 `$…$`, `$$…$$`를 더했다 */
export const createMarked = () =>
  new Marked({
    gfm: true,
    extensions: [
      {
        name: 'math',
        level: 'block',
        start: (source) => source.search(/^\$\$/m),
        tokenizer(source) {
          const match = /^\$\$\s*([\s\S]+?)\s*\$\$[ \t]*(?:\n|$)/.exec(source);
          return match ? { type: 'math', raw: match[0], text: match[1]!, isBlock: true } : undefined;
        },
      },
      {
        name: 'math',
        level: 'inline',
        start: (source) => source.search(/\$[^\s$]/),
        tokenizer(source) {
          const match = /^\$(?=[^\s$])((?:\\.|[^$\n\\])*[^\s$\\])\$(?!\d)/.exec(source);
          return match ? { type: 'math', raw: match[0], text: match[1]!, isBlock: false } : undefined;
        },
        renderer(token) {
          return escapeHtml(token.raw.trim());
        },
      },
      {
        name: 'highlight',
        level: 'inline',
        start: (source) => source.search(/==[^\s=]/),
        tokenizer(source) {
          const match = /^==(?=[^\s=])((?:[^=\n]|=(?!=))*[^\s=])==(?!=)/.exec(source);
          return match ? { type: 'highlight', raw: match[0], tokens: this.lexer.inlineTokens(match[1]!) } : undefined;
        },
        renderer(token) {
          return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`;
        },
      },
    ],
  });

export const isSafeLink = (href: string): boolean => /^(?:https?:|mailto:)/i.test(href);
export const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const KEPT = new Set(['table', 'thead', 'tbody', 'tr', 'th', 'td', 'br', 'sup', 'sub', 'u', 'strong', 'em', 'p']);
/** 표를 그리는 태그만 남긴다. 속성은 칸을 합치는 것만 남긴다 */
export function cleanHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .replace(/<(\/?)([a-z][\w-]*)([^>]*)>|<|>/gi, (whole, closing?: string, name?: string, attributes = '') => {
      if (!name) return whole === '<' ? '&lt;' : '&gt;';
      const tag = name.toLowerCase();
      if (!KEPT.has(tag)) return '';
      const spans = [...String(attributes).matchAll(/\b(colspan|rowspan)="(\d{1,3})"/gi)].map(([, key, value]) => ` ${key!.toLowerCase()}="${value}"`).join('');
      return tag === 'br' ? '<br />' : `<${closing}${tag}${closing ? '' : spans}>`;
    });
}
