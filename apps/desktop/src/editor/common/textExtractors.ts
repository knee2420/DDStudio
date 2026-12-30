import type { Uri } from 'contracts';
import { createTextExtractor, MARKDOWN_LINK, MARKDOWN_LINK_IN_BRACKETS, plainTextExtractor, WIKI_LINK, type Extractor, type LineMatch } from 'search-index';
import { extensionOf } from '../../base/common/path';
import { isTextFile } from '../../platform/files/common/files';
import { requireMarkdownEngine, type MarkdownEngine } from './markdownEngine';

interface TextExtractor {
  extensions: readonly string[];
  extract: Extractor;
  /** 한 줄에서 사람이 읽을 글의 자리. 파일의 문법이 그대로 보이지 않게 한다 */
  readable?: (line: string) => readonly [start: number, end: number] | null;
}
const extractors = new Map<string, TextExtractor>();

/** 새 문서 형식은 여기에 등록한다. 찾기, 백링크, 이름 바꾸기가 함께 알게 된다 */
export function registerTextExtractor(extractor: TextExtractor): void {
  for (const extension of extractor.extensions) extractors.set(extension, extractor);
}
/** 뽑는 법을 바꾸면 올린다. 모든 작업 폴더를 다시 색인한다 */
export const EXTRACTOR_VERSION = '3';

/** 글이 든 파일이 아니면 null */
export const extractorFor = (uri: Uri): Extractor | null => extractors.get(extensionOf(uri))?.extract ?? (isTextFile(uri) ? plainTextExtractor : null);

export function toReadable<T extends LineMatch>(uri: Uri, match: T): T {
  const place = extractors.get(extensionOf(uri))?.readable?.(match.text);
  if (!place) return match;
  const [from, to] = place;
  const ranges = match.ranges.filter(([start, end]) => start >= from && end <= to).map(([start, end]): [number, number] => [start - from, end - from]);
  return ranges.length > 0 ? { ...match, text: match.text.slice(from, to), ranges } : match;
}

/** 표준 Markdown의 링크 */
const LINKS = [MARKDOWN_LINK, MARKDOWN_LINK_IN_BRACKETS];
/** 문서(.md)의 표기는 편집기의 약속에서 받는다. 편집기를 불러온 뒤에 처음 쓸 때 만든다. 많은 파일을 훑으므로 문서로 읽지는 않는다 */
let markdown: { engine: MarkdownEngine; extract: Extractor } | null = null;
const extractMarkdown: Extractor = (text) => {
  const engine = requireMarkdownEngine();
  if (markdown?.engine !== engine) {
    markdown = { engine, extract: createTextExtractor({ links: [...LINKS, ...engine.referencePatterns('document'), ...engine.referencePatterns('address')], tags: engine.referencePatterns('tag'), markdown: true }) };
  }
  return markdown.extract(text);
};
registerTextExtractor({ extensions: ['md', 'markdown'], extract: extractMarkdown });
/** 불릿의 글과 메모가 한 줄에 하나씩 있다 */
const OUTLINE_LINE = /^(\s*"(?:text|note|title)":\s*")(.*?)"?,?\s*$/;
registerTextExtractor({
  extensions: ['outline'],
  extract: createTextExtractor({
    links: [WIKI_LINK, ...LINKS, /"target":\s*"(?<target>[^"#]+)/],
    markdown: false,
    tags: /(?<=\s|\\n|"(?:text|note)":\s*")#(?<tag>[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu,
  }),
  readable(line) {
    const found = OUTLINE_LINE.exec(line);
    return found ? [found[1]!.length, found[1]!.length + found[2]!.length] : null;
  },
});
