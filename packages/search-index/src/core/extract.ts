import type { Extractor, FoundHeading, FoundLink, FoundTag } from '../contract/types';

/** `target`이라는 이름의 묶음이 있어야 한다 */
export const WIKI_LINK = /\[\[(?<target>[^\]|#\n]+)/g;
export const MARKDOWN_LINK = /\]\((?<target>[^()\s<>#]+)/g;
/** 빈칸이 든 주소 : [글](<폴더/내 문서.md>) */
export const MARKDOWN_LINK_IN_BRACKETS = /\]\(<(?<target>[^<>#\n]+)/g;

const WEB = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const CODE = /^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\1|(?![\s\S]))|`[^`\n]+`/gm;
const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*$/gm;
const TAG = /(?<=^|\s)#(?<tag>[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gmu;
const PROPERTIES = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const TAG_PROPERTY = /^tags?:[ \t]*(.*)((?:\r?\n[ \t]*-[ \t]+.*)*)/m;

/** 자리를 그대로 두려고 같은 길이의 빈칸으로 바꾼다 */
const blank = (text: string) => text.replace(/[^\n]/g, ' ');

function propertyTags(text: string): string[] {
  const properties = PROPERTIES.exec(text)?.[1];
  const found = properties === undefined ? null : TAG_PROPERTY.exec(properties);
  if (!found) return [];
  const items = found[2] ? found[2].split('\n').map((line) => line.replace(/^\s*-\s+/, '')) : found[1]!.replace(/^\[|\]\s*$/g, '').split(',');
  return items.map((item) => item.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/^#/, '')).filter(Boolean);
}

export interface TextExtractorOptions {
  links: readonly RegExp[];
  /** 마크다운의 제목, 태그, 코드 칸을 안다 */
  markdown: boolean;
  /** 태그. `tag`라는 이름의 묶음이 있어야 한다. 마크다운이면 적지 않아도 `#태그`를 안다 */
  tags?: RegExp | readonly RegExp[];
}

export function createTextExtractor({ links: patterns, markdown, tags: tagPatterns = markdown ? [TAG] : [] }: TextExtractorOptions): Extractor {
  const withPlaces = (pattern: RegExp) => new RegExp(pattern.source, [...new Set(`${pattern.flags}gd`)].join(''));
  const linkPatterns = patterns.map(withPlaces);
  const tagSources = [tagPatterns].flat().map(withPlaces);
  return (text) => {
    // 코드에 적힌 [[ ]]와 #은 링크도 태그도 아니다
    const prose = markdown ? text.replace(CODE, blank) : text;
    const links: FoundLink[] = [];
    for (const pattern of linkPatterns) {
      for (const match of prose.matchAll(pattern)) {
        const [start, end] = match.indices!.groups!['target']!;
        const target = text.slice(start, end);
        if (target.trim() && !WEB.test(target.trim())) links.push({ target, start, end });
      }
    }
    links.sort((a, b) => a.start - b.start);
    const headings: FoundHeading[] = markdown ? [...prose.matchAll(HEADING)].map((match) => ({ level: match[1]!.length, text: match[2]!, start: match.index })) : [];
    const tagPlaces: FoundTag[] = tagSources
      .flatMap((pattern) => [...prose.matchAll(pattern)].map((match) => ({ tag: match.groups!['tag']!, start: match.indices!.groups!['tag']![0], end: match.indices!.groups!['tag']![1] })))
      .sort((a, b) => a.start - b.start);
    const tags = [...new Set([...(markdown ? propertyTags(text) : []), ...tagPlaces.map(({ tag }) => tag)])];
    return { links, headings, tags, tagPlaces };
  };
}

/** 글만 있고 링크가 없는 파일 */
export const plainTextExtractor: Extractor = () => ({ links: [], headings: [], tags: [] });
export const markdownExtractor: Extractor = createTextExtractor({ links: [WIKI_LINK, MARKDOWN_LINK, MARKDOWN_LINK_IN_BRACKETS], markdown: true });
