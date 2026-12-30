import type { Uri } from 'contracts';
import type { MarkdownNotation } from 'editor-blocknote';
import { parseInline } from 'editor-outline';
import { isMarkdown } from './editorRegistry';
import { requireMarkdownEngine } from './markdownEngine';

/** 글이 아니라 표기인 자리. 무엇이 표기인지는 그 문서의 편집기가 안다. 문서(.md)는 `ensureMarkdownEngine()`을 기다린 뒤에 묻는다 */
export const readNotations = (uri: Uri, text: string): readonly MarkdownNotation[] => (isMarkdown(uri) ? requireMarkdownEngine().readNotations(text).notations : bulletNotations(text));

/** 아웃라인의 불릿은 글과 몇 가지 표기뿐이다 */
function bulletNotations(text: string): MarkdownNotation[] {
  return parseInline(text).flatMap((token): MarkdownNotation[] => {
    const { kind, start } = token;
    const own = { start, end: start + token.text.length };
    switch (kind) {
      case 'text':
        return [];
      case 'code':
        return [{ name: 'code', title: '코드', start: own.start - 1, end: own.end + 1, words: [], label: own, refers: null }];
      case 'tag':
        return [{ name: 'hashtag', title: '태그', ...own, words: [], label: own, refers: { to: 'tag', value: token.target.slice(1), start: own.start + 1, end: own.end } }];
      case 'wikilink': {
        const open = text.lastIndexOf('[[', start);
        const value = token.target.replace(/#.*$/, '');
        return [{ name: 'wikilink', title: '문서 링크', start: open, end: text.indexOf(']]', own.end) + 2, words: [], label: own, refers: value ? { to: 'document', value, start: open + 2, end: open + 2 + value.length } : null }];
      }
      case 'link': {
        const address = token.text === token.target ? start : text.indexOf(token.target, own.end);
        const refers = { to: 'address' as const, value: token.target, start: address, end: address + token.target.length };
        return [address === start ? { name: 'link', title: '링크', ...own, words: [], label: own, refers } : { name: 'link', title: '링크', start: start - 1, end: refers.end + 1, words: [own], label: own, refers }];
      }
    }
  });
}
