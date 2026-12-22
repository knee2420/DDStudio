import type { AnyExtension, JSONContent } from '@tiptap/core';
import { documentExtensions } from './documentExtensions';
import { DocumentMarkdownManager } from './DocumentMarkdownManager';

// 편집기 없이 하는 변환. 편집기가 있으면 editor.getMarkdown()과 editor.markdown을 쓴다 (DocumentMarkdown.ts)

const NO_EXTENSIONS: AnyExtension[] = [];
const managers = new WeakMap<readonly AnyExtension[], DocumentMarkdownManager>();

/** Markdown → 문서(JSON) */
export const parseMarkdown = (markdown: string, extra: AnyExtension[] = NO_EXTENSIONS): JSONContent => markdownManager(extra).parse(markdown);

/** 문서(JSON) → Markdown */
export const serializeMarkdown = (doc: JSONContent, extra: AnyExtension[] = NO_EXTENSIONS): string => markdownManager(extra).serialize(doc);

/** Markdown을 최상위 블록의 원문으로 나눈다. 이어 붙이면 원본과 같다 */
export const splitBlocks = (markdown: string) => markdownManager(NO_EXTENSIONS).instance.lexer(markdown);

/** 확장 목록이 같으면 변환기를 다시 만들지 않는다 */
function markdownManager(extra: AnyExtension[]): DocumentMarkdownManager {
  let manager = managers.get(extra);
  if (!manager) {
    manager = new DocumentMarkdownManager([...documentExtensions(extra), ...extra]);
    managers.set(extra, manager);
  }
  return manager;
}
