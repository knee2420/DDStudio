import {
  createAtomBlockMarkdownSpec,
  createBlockMarkdownSpec,
  createInlineMarkdownSpec,
  parseAttributes,
  serializeAttributes,
  type JSONContent,
  type MarkdownToken,
  type MarkdownTokenizer,
} from '@tiptap/core';

/**
 * Tiptap 확장이 없는 노드의 저장 표기. 표기는 Tiptap의 세 가지만 쓴다.
 * - 안에 블록을 담는 것: `:::이름 {키="값"}` … `:::`
 * - 안이 빈 블록: `:::이름 {키="값"} :::`
 * - 문장 안: `[이름 키="값"]`
 */

export function containerBlock(name: string, allowedAttributes: string[] = [], emptyContent: JSONContent[] = [{ type: 'paragraph' }]) {
  const spec = createBlockMarkdownSpec({ nodeName: name, allowedAttributes, ...attributes });
  const parse: typeof spec.parseMarkdown = (token, helpers) => {
    const node = spec.parseMarkdown(token, helpers) as JSONContent;
    return node.content?.length ? node : { ...node, content: emptyContent };
  };
  const { tokenize } = spec.markdownTokenizer;
  const markdownTokenizer: MarkdownTokenizer = {
    ...spec.markdownTokenizer,
    tokenize: (...args) => {
      const token = tokenize(...args);
      return token && { ...token, tokens: withParagraphs(token.tokens) };
    },
  };
  return { ...spec, parseMarkdown: parse, markdownTokenizer };
}

/** 목록 안에서는 문단이 글자 토큰으로 나온다. 그대로 두면 블록이 되지 못하고 글이 사라진다 */
export const withParagraphs = (tokens: MarkdownToken[] = []): MarkdownToken[] => tokens.map((token) => (token.type === 'text' ? { ...token, type: 'paragraph' } : token));

export const atomBlock = (name: string, allowedAttributes: string[] = []) =>
  createAtomBlockMarkdownSpec({ nodeName: name, allowedAttributes, ...attributes });

export function inlineAtom(nodeName: string, name: string, allowedAttributes: string[]) {
  const spec = createInlineMarkdownSpec({ nodeName, name, allowedAttributes, selfClosing: true, ...attributes });
  return { ...spec, markdownTokenizer: requireAttribute(spec.markdownTokenizer, allowedAttributes) };
}

/** Tiptap은 이름만 맞으면 읽어서 `[date](주소)` 같은 링크까지 가져간다. 이 속성 가운데 하나라도 있을 때만 읽게 한다 */
export const requireAttribute = (tokenizer: MarkdownTokenizer, names: string[]): MarkdownTokenizer => ({
  ...tokenizer,
  tokenize: (...args) => {
    const token = tokenizer.tokenize(...args);
    return names.some((name) => typeof token?.attributes?.[name] === 'string') ? token : undefined;
  },
});

/** 표기를 깨는 글자는 문자 참조로 적는다 */
const CODES: [string, string][] = [['"', '&quot;'], ['{', '&#123;'], ['}', '&#125;'], ['[', '&#91;'], [']', '&#93;'], ['|', '&#124;']];

const encode = (value: string) =>
  CODES.reduce((text, [char, code]) => text.replaceAll(char, code), value.replace(/\n/g, ' ').replace(/&(?=\w+;|#\d+;)/g, '&amp;'));
const decode = (value: string) => CODES.reduce((text, [char, code]) => text.replaceAll(code, char), value).replaceAll('&amp;', '&');
/** 글에 적힌 문자 참조(`&lt;`)를 보이는 글자로 */
export const decodeText = (value: string) => decode(value.replaceAll('&lt;', '<').replaceAll('&gt;', '>'));

const mapText = (attrs: Record<string, unknown>, change: (value: string) => string) =>
  Object.fromEntries(Object.entries(attrs).map(([key, value]) => [key, typeof value === 'string' ? change(value) : value]));

const attributes = {
  serializeAttributes: (attrs: Record<string, unknown>): string =>
    serializeAttributes(mapText(Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== '')), encode)),
  parseAttributes: (source: string): Record<string, unknown> => mapText(parseAttributes(source), decode),
};
