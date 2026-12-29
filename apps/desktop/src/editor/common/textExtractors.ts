import type { Uri } from 'contracts';
import { createTextExtractor, MARKDOWN_LINK, MARKDOWN_LINK_IN_BRACKETS, plainTextExtractor, WIKI_LINK, type Extractor, type LineMatch } from 'search-index';
import { extensionOf } from '../../base/common/path';
import { isTextFile } from '../../platform/files/common/files';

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
export const EXTRACTOR_VERSION = '2';

/** 글이 든 파일이 아니면 null */
export const extractorFor = (uri: Uri): Extractor | null => extractors.get(extensionOf(uri))?.extract ?? (isTextFile(uri) ? plainTextExtractor : null);

export function toReadable<T extends LineMatch>(uri: Uri, match: T): T {
  const place = extractors.get(extensionOf(uri))?.readable?.(match.text);
  if (!place) return match;
  const [from, to] = place;
  const ranges = match.ranges.filter(([start, end]) => start >= from && end <= to).map(([start, end]): [number, number] => [start - from, end - from]);
  return ranges.length > 0 ? { ...match, text: match.text.slice(from, to), ranges } : match;
}

const LINKS = [WIKI_LINK, MARKDOWN_LINK, MARKDOWN_LINK_IN_BRACKETS];
/** `:::video {src="영상.mp4"} :::` */
const MEDIA_BLOCK = /:::(?:video|audio|pdf)[ \t]*\{(?:"[^"\n]*"|[^"}\n])*?\bsrc="(?<target>[^"\n]+)/;
registerTextExtractor({
  extensions: ['md', 'markdown'],
  // 문서 이름표, 끼워 넣은 문서, 함께 쓰는 블록. 그다음은 영상, 소리, PDF 블록
  extract: createTextExtractor({ links: [...LINKS, /(?:wikilink|documentEmbed|syncedBlock)[^\]\n]*?target="(?<target>[^"#]+)/, MEDIA_BLOCK], markdown: true }),
});
/** 불릿의 글과 메모가 한 줄에 하나씩 있다 */
const OUTLINE_LINE = /^(\s*"(?:text|note|title)":\s*")(.*?)"?,?\s*$/;
registerTextExtractor({
  extensions: ['outline'],
  extract: createTextExtractor({
    links: [...LINKS, /"target":\s*"(?<target>[^"#]+)/],
    markdown: false,
    tags: /(?<=\s|\\n|"(?:text|note)":\s*")#(?<tag>[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu,
  }),
  readable(line) {
    const found = OUTLINE_LINE.exec(line);
    return found ? [found[1]!.length, found[1]!.length + found[2]!.length] : null;
  },
});
