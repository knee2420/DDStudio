import type { JSONContent } from '@tiptap/core';

/** 저장할 때 글자를 그대로 내보내는 마크 (RawMarkdown.ts, StarterKit의 code) */
const VERBATIM_MARKS = new Set(['code', 'rawInline']);
const VERBATIM_BLOCKS = new Set(['codeBlock', 'rawBlock']);

/**
 * 글자와 주소가 같은 링크를 쓰는 모양. 원본이 주소만 있었으면 주소만(bare), 새로 만든 것은 <주소>(angle).
 * 그 밖에는 [글자](주소)로 쓴다.
 */
export function linkForm(attrs: Record<string, unknown> | undefined, text: string): 'bare' | 'angle' | 'full' {
  const href = String(attrs?.href ?? '');
  if (attrs?.bare && [href, href.replace(/^http:\/\//, ''), href.replace(/^mailto:/, '')].includes(text)) return 'bare';
  if (!attrs?.title && text === href && /^https?:\/\/[^\s<>]+$/.test(href)) return 'angle';
  return 'full';
}

/**
 * 글자가 Markdown 표기로 읽히지 않게 역슬래시를 붙인다.
 * 원본을 되도록 바꾸지 않으려고, 실제로 표기가 될 수 있는 자리에만 붙인다.
 */
export function escapeText(text: string, node: JSONContent, parent?: JSONContent): string {
  const marks = (node.marks ?? []).map((mark) => mark.type);
  // 글자가 아닌 것을 저장할 글자로 바꿔 둔 것 (DocumentMarkdownManager.ts)
  if (node.atom) return text;
  if (VERBATIM_BLOCKS.has(parent?.type ?? '') || marks.some((mark) => VERBATIM_MARKS.has(mark))) return text;
  if (marks.includes('escape')) return Array.from(text, (char) => `\\${char}`).join('');

  const link = node.marks?.find((mark) => mark.type === 'link');
  if (link && linkForm(link.attrs, text) !== 'full') return text;

  // 문단에 글자 조각이 하나뿐이면, 짝이 없는 기호는 표기가 될 수 없다
  const alone = (parent?.content?.length ?? 1) === 1;
  const paired = (mark: string) => !alone || text.indexOf(mark) !== text.lastIndexOf(mark);

  return text
    .replace(/\\(?=[!-/:-@[-`{-~]|$)/g, '\\\\')
    .replace(/`/g, (char) => (paired(char) ? '\\`' : char))
    .replace(/[*_]/g, (char, offset: number) => {
      const before = text[offset - 1] ?? (alone ? ' ' : '');
      const after = text[offset + 1] ?? (alone ? ' ' : '');
      if (!paired(char)) return char;
      if (/\s/.test(before) && /\s/.test(after)) return char;
      if (char === '_' && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) return char;
      return `\\${char}`;
    })
    .replace(/~~/g, (mark) => (paired(mark) ? '\\~\\~' : mark))
    .replace(/\[(?=\^|(?:@|wikilink|date|tag) +\w+=)|\](?=[([])/g, '\\$&')
    .replace(/<(?=[A-Za-z/!?])/g, '\\<')
    .replace(/&(?=(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|lt|gt|quot|amp);)/g, '\\&')
    .replace(/\{(?=\+\+|--)/g, '\\{')
    // 글자로 친 `$a$`가 다시 열 때 수식이 되지 않게 한다
    .replace(/\$(?=(?!\s)(?:\\[^\n]|[^\\$\n])+(?<!\s)\$(?!\d))/g, '\\$')
    // 수식 바로 뒤의 숫자는 닫는 `$`를 돈의 표시로 만든다
    .replace(/^\d/, (digit) => (previous(node, parent)?.type === 'inlineMath' ? `&#${digit.charCodeAt(0)};` : digit));
}

const previous = (node: JSONContent, parent?: JSONContent) => parent?.content?.[parent.content.indexOf(node) - 1];

/** 줄 맨 앞에 있으면 블록이 되는 표기 */
const BLOCK_START = new RegExp(
  '^( {0,3})(?=' +
    [
      '#{1,6}(?:\\s|$)', // 제목
      '[-+*](?:\\s|$)', // 목록
      '>', // 인용
      '~~~', // 코드 블록
      '\\$\\$', // 수식 블록
      '=+[ \\t]*$|-{2,}[ \\t]*$|(?:[-*_][ \\t]*){3,}$', // 밑줄 제목, 구분선
      '\\|?[ \\t]*:?-+:?[ \\t]*(?:\\|[ \\t]*:?-+:?[ \\t]*)+\\|?[ \\t]*$', // 표의 둘째 줄
      '\\[[^\\]\\n]+\\]:', // 링크 정의
      ':::(?:callout|columns|column|tabs|tab|toc|syncedSource|syncedBlock|documentEmbed|bookmark|embed|pdf|video|audio|youtube)\\b', // 우리 블록
    ].join('|') +
    ')',
  'gm',
);
const ORDERED_START = /^( {0,3}\d{1,9})(?=[.)](?:\s|$))/gm;

/** 문단의 줄 맨 앞이 블록 표기로 읽히지 않게 한다. `### 글자`라고 쓴 글이 제목이 되지 않는다 */
export function escapeLineStarts(markdown: string): string {
  return markdown.replace(BLOCK_START, '$1\\').replace(ORDERED_START, '$1\\');
}
