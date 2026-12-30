import type { MarkdownToken } from '@tiptap/core';
import { basicBlocks } from './basicBlocks';
import type { Contribution } from './DocumentEditor';
import { documentMarkdown } from './markdown/markdown';
import { decodeText } from './markdown/tiptapNotation';
import { normalizeOffsets, readBlocksOf, type MarkdownBlock } from './markdownDocument';
import type { MarkdownSyntax, SyntaxReference } from './markdownSyntax';

// 원문을 「화면에 보이는 글」과 「글이 아닌 표기」로 나눈다.
// 블록의 자리는 markdownDocument가 알고, 문장 안은 편집기의 토크나이저가 안다. 표기의 뜻은 약속(markdownSyntax)에 적힌 대로다.

export interface MarkdownSpan {
  start: number;
  end: number;
}

/** 본문에 보이는 글 한 조각. 문자 참조(`&amp;`)만 빼면 원문과 글자가 같다 */
export interface ShownText extends MarkdownSpan {
  text: string;
}

/** 글이 아니라 표기인 자리 하나 */
export interface MarkdownNotation extends MarkdownSpan {
  /** 약속의 이름. 표준 표기는 `link`, `code`, `html`, `linkDefinition` */
  name: string;
  title: string;
  /** 이 안에서도 사람이 읽는 글인 자리. 링크에 보일 글이나 콜아웃의 제목이다. 나머지는 고치면 뜻이 깨진다 */
  words: MarkdownSpan[];
  /** 본문에 보이는 글이 적힌 자리. `[[문서|보일 글]]`이면 「보일 글」이다. 보이는 글이 없으면 null */
  label: MarkdownSpan | null;
  /** 가리키는 것. 자리는 값이 적힌 곳이다 */
  refers: { to: SyntaxReference['to']; value: string; start: number; end: number } | null;
}

/** 자리는 모두 받은 원문에서 센다. 앞에서부터 차례대로다 */
export interface MarkdownReading {
  shown: ShownText[];
  notations: MarkdownNotation[];
}

/** 약속이 없는 표준 Markdown */
const STANDARD = { link: '링크', code: '코드', html: 'HTML', linkDefinition: '링크 정의' } as const;

type InlineToken = MarkdownToken & { raw?: string; text?: string; href?: string; label?: string; tokens?: InlineToken[]; attributes?: Record<string, unknown> };

/** 원문에서 줄머리 기호를 벗긴 글. 글자마다 원래 자리를 안다 */
interface Region {
  text: string;
  at(index: number): number;
}

const readings = new WeakMap<readonly Contribution[], ReturnType<typeof createReader>>();

/**
 * 원문에서 보이는 글과 표기를 읽는다. 바뀌지 않은 문단은 다시 읽지 않는다.
 * 같은 원문을 `readDocumentBlocks`로 읽어 둔 것이 있으면 blocks로 준다
 */
export function readDocumentNotations(markdown: string, extensions: readonly Contribution[] = [], blocks?: readonly MarkdownBlock[]): MarkdownReading {
  let read = readings.get(extensions);
  if (!read) readings.set(extensions, (read = createReader(extensions)));
  return read(markdown, blocks);
}

/** 이만큼의 문단을 기억한다 */
const REMEMBERED = 4000;

function createReader(extensions: readonly Contribution[]) {
  const converter = documentMarkdown(extensions);
  const syntaxes = [basicBlocks, ...extensions].flatMap(({ syntax = [] }) => syntax);
  const byName = new Map(syntaxes.map((syntax) => [syntax.name, syntax]));
  const byToken = new Map<string, MarkdownSyntax[]>();
  for (const syntax of syntaxes) {
    if (syntax.kind === 'block' || syntax.kind === 'style') continue;
    for (const token of [syntax.name, ...(syntax.inline?.tokens ?? [])]) byToken.set(token, [...(byToken.get(token) ?? []), syntax]);
  }
  const syntaxOf = (type: string, raw: string) => byToken.get(type)?.find(({ inline }) => !inline?.pattern || inline.pattern.test(raw));
  const remembered = new Map<string, MarkdownReading>();

  return (markdown: string, given?: readonly MarkdownBlock[]): MarkdownReading => {
    const { norm, toOrig } = normalizeOffsets(markdown);
    const shown: ShownText[] = [];
    const notations: MarkdownNotation[] = [];
    const links: Record<string, { href: string; title: string }> = {};
    let linkKey = '';

    const place = (region: Region, { start, end }: MarkdownSpan): MarkdownSpan => ({ start: toOrig(region.at(start)), end: toOrig(region.at(end - 1) + 1) });
    const show = (region: Region, span: MarkdownSpan, text = region.text.slice(span.start, span.end)) => {
      if (span.end <= span.start) return;
      if (text.length !== span.end - span.start) return void shown.push({ ...place(region, span), text });
      // 벗긴 줄머리를 건너는 글은 나눈다. 조각마다 원문과 글자가 같다
      for (let from = span.start; from < span.end; ) {
        let to = from + 1;
        while (to < span.end && toOrig(region.at(to)) === toOrig(region.at(from)) + to - from) to += 1;
        shown.push({ ...place(region, { start: from, end: to }), text: text.slice(from - span.start, to - span.start) });
        from = to;
      }
    };
    const note = (region: Region, notation: MarkdownNotation) =>
      notations.push({
        ...notation,
        ...place(region, notation),
        words: notation.words.filter(({ start, end }) => end > start).map((span) => place(region, span)),
        label: notation.label && notation.label.end > notation.label.start ? place(region, notation.label) : null,
        refers: notation.refers && { ...notation.refers, ...place(region, notation.refers) },
      });

    const inline = (region: Region) => {
      if (region.text.trim() === '') return;
      const key = `${linkKey}\n${region.text}`;
      let own = remembered.get(key);
      if (own) remembered.delete(key);
      else own = readInline(region.text, converter.splitInline(region.text, links) as unknown as InlineToken[], syntaxOf);
      remembered.set(key, own);
      if (remembered.size > REMEMBERED) remembered.delete(remembered.keys().next().value!);
      for (const { start, end, text } of own.shown) show(region, { start, end }, text);
      for (const notation of own.notations) note(region, notation);
    };

    const walk = (region: Region, isDocument: boolean) => {
      // 줄바꿈을 바꿔 읽은 글이면 자리가 달라 쓰지 못한다
      const blocks = (isDocument && norm === markdown ? given : undefined) ?? readBlocksOf(region.text, extensions, isDocument);
      const children = new Map<number, MarkdownBlock[]>();
      for (const block of blocks) if (block.parentIndex !== null) children.set(block.parentIndex, [...(children.get(block.parentIndex) ?? []), block]);
      if (isDocument) {
        for (const { type, text } of blocks) {
          const found = type === 'linkDefinition' && /^ {0,3}\[([^\]\n]+)\]:\s*<?([^\s>]+)/.exec(text);
          if (found) links[found[1]!.toLowerCase().replace(/\s+/g, ' ')] ??= { href: found[2]!, title: '' };
        }
        linkKey = JSON.stringify(links);
      }
      blocks.forEach((block, index) => readBlock(region, block, children.get(index) ?? []));
    };

    const readBlock = (region: Region, block: MarkdownBlock, children: readonly MarkdownBlock[]) => {
      const { type, start, end, text } = block;
      const whole = { start, end };
      const lines = (each: (line: string, index: number) => number | null) => strip(region, whole, children, each);
      const standard = (name: keyof typeof STANDARD, words: MarkdownSpan[] = []) => note(region, { name, title: STANDARD[name], ...whole, words, label: null, refers: null });

      // `:::이름 {키="값"}`. 안의 블록은 따로 읽는다. 편집기가 모르는 이름이면 문단이다
      if (text.startsWith(':::') && type !== 'paragraph') {
        const syntax = byName.get(type);
        const head = text.split('\n', 1)[0]!;
        if (!syntax) return;
        note(region, notationOf(syntax, head, block.options, start));
        for (const span of visibleSpans(syntax, head, block.options, start)) show(region, span);
        return;
      }
      switch (type) {
        case 'heading': {
          const isUnderlined = !/^ {0,3}#/.test(text);
          const last = text.split('\n').length - 1;
          const own = lines((line, index) => (isUnderlined ? (index === last ? null : indentOf(line)) : /^ {0,3}#{1,6}[ \t]*/.exec(line)![0].length));
          return inline(isUnderlined ? own : cut(own, 0, own.text.replace(/(?:^|[ \t]+)#+[ \t]*$/, '').length));
        }
        case 'paragraph':
          return inline(lines(indentOf));
        case 'image': {
          inline(lines(indentOf));
          const caption = /\s"([^"\n]*)"\)\s*$/.exec(text);
          return caption ? show(region, { start: start + caption.index + 2, end: start + caption.index + 2 + caption[1]!.length }) : undefined;
        }
        case 'listItem': {
          const marker = /^[ \t]*(?:[-*+]|\d+[.)])(?:[ \t]{1,4}(?=\S)|[ \t]?)/.exec(text)?.[0].length ?? 0;
          const box = /^\[[ xX]\][ \t]+/.exec(text.slice(marker))?.[0].length ?? 0;
          const own = lines((line, index) => (index === 0 ? marker + box : Math.min(indentOf(line), marker)));
          return own.text.trimEnd().includes('\n') ? walk(own, false) : inline(own);
        }
        case 'quote':
        case 'callout': {
          const title = type === 'callout' ? /^>\s*\[![\w-]+\][+-]?[ \t]*/.exec(text)?.[0].length : undefined;
          const syntax = byName.get('callout');
          if (title !== undefined && syntax) {
            const first = text.split('\n', 1)[0]!.length;
            note(region, { name: 'callout', title: syntax.title, start, end: start + first, words: [{ start: start + title, end: start + first }], label: null, refers: null });
          }
          return walk(lines((line, index) => (index === 0 && title !== undefined ? null : /^ {0,3}>? ?/.exec(line)![0].length)), false);
        }
        case 'footnote': {
          const label = /^\[\^[^\]\s]+\]:[ \t]*/.exec(text)![0].length;
          note(region, { name: 'footnote', title: byName.get('footnote')?.title ?? type, start, end: start + label, words: [], label: null, refers: null });
          return walk(lines((line, index) => (index === 0 ? label : /^(?: {1,4}|\t)?/.exec(line)![0].length)), false);
        }
        case 'toggle': {
          const [, open, title] = /^(<details>\n<summary>)([^\n]*)<\/summary>/.exec(text) ?? [];
          if (open !== undefined) inline(cut(region, start + open.length, start + open.length + title!.length));
          return;
        }
        case 'table': {
          if (block.options.format === 'html') {
            for (const cell of text.matchAll(/^<(td|th)[^>\n]*>\n([\s\S]*?)^<\/\1>$/gm)) {
              const from = start + cell.index + cell[0].indexOf('\n') + 1;
              walk(cut(region, from, from + cell[2]!.length), false);
            }
            return;
          }
          let from = start;
          text.split('\n').forEach((line, index) => {
            if (index !== 1) for (const cell of cellsOf(line)) inline(unescapePipes(cut(region, from + cell.start, from + cell.end)));
            from += line.length + 1;
          });
          return;
        }
        case 'code': {
          const fence = /^[ \t]*(`{3,}|~{3,})/.exec(text)?.[1];
          const count = text.split('\n').length;
          const own = lines((line, index) => (fence && (index === 0 || (index === count - 1 && line.trim().startsWith(fence))) ? null : 0));
          return show(own, { start: 0, end: own.text.length });
        }
        case 'linkDefinition':
          show(region, whole);
          return standard('linkDefinition');
        case 'html': {
          show(region, whole);
          const words = text.startsWith('%%') ? [] : [...text.matchAll(/(?<=>|^)[^<>]+(?=<|$)/g)].map(({ index, 0: found }) => ({ start: start + index, end: start + index + found.length }));
          return standard('html', words);
        }
        case 'list':
          return inline(lines((line) => LIST_LINE.exec(line)?.[0].length ?? indentOf(line)));
        case 'divider':
          return;
        case 'properties':
          return show(region, whole);
        default: {
          const syntax = byName.get(type);
          if (!syntax) return inline(lines(indentOf));
          note(region, notationOf(syntax, text, block.options, start));
          for (const span of visibleSpans(syntax, text, block.options, start)) show(region, span);
        }
      }
    };

    walk({ text: norm, at: (index) => index }, true);
    const inOrder = (a: MarkdownSpan, b: MarkdownSpan) => a.start - b.start || b.end - a.end;
    return { shown: shown.sort(inOrder), notations: notations.sort(inOrder) };
  };
}

const LIST_LINE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
const indentOf = (line: string) => /^[ \t]*/.exec(line)![0].length;

const cut = (region: Region, start: number, end: number): Region => ({ text: region.text.slice(start, end), at: (index) => region.at(start + index) });

/** 블록의 줄마다 앞의 몇 글자를 벗긴다. null이면 그 줄을 뺀다. 안의 블록이 차지한 줄도 뺀다 */
function strip(region: Region, { start, end }: MarkdownSpan, children: readonly MarkdownBlock[], each: (line: string, index: number) => number | null): Region {
  const lines: { text: string; from: number }[] = [];
  let from = start;
  region.text.slice(start, end).split('\n').forEach((line, index) => {
    const isChild = children.some((child) => child.start <= from + line.length && from < child.end);
    const taken = isChild ? null : each(line, index);
    if (taken !== null) lines.push({ text: line.slice(taken), from: from + taken });
    from += line.length + 1;
  });
  const at: number[] = [];
  for (const line of lines) for (let index = 0; index <= line.text.length; index += 1) at.push(region.at(line.from + index));
  return { text: lines.map(({ text }) => text).join('\n'), at: (index) => at[index] ?? region.at(end) };
}

/** 표의 한 줄에서 칸마다의 자리 */
function cellsOf(line: string): MarkdownSpan[] {
  const cells: MarkdownSpan[] = [];
  let from = /^[ \t]*\|?/.exec(line)![0].length;
  for (const bar of [...line.slice(from).matchAll(/(?<!\\)\||$/g)].map(({ index }) => index + from)) {
    const text = line.slice(from, bar);
    if (text.trim() !== '') cells.push({ start: from + indentOf(text), end: from + text.trimEnd().length });
    from = bar + 1;
  }
  return cells;
}

/** 표의 칸 안에서 `\|`는 그냥 `|`다 */
function unescapePipes(region: Region): Region {
  if (!region.text.includes('\\|')) return region;
  const kept = [...region.text].map((_, index) => index).filter((index) => !(region.text[index] === '\\' && region.text[index + 1] === '|'));
  return { text: kept.map((index) => region.text[index]).join(''), at: (index) => region.at(kept[index] ?? region.text.length) };
}

/** 문장 하나를 읽는다. 자리는 그 문장에서 센다 */
function readInline(source: string, tokens: readonly InlineToken[], syntaxOf: (type: string, raw: string) => MarkdownSyntax | undefined): MarkdownReading {
  const shown: ShownText[] = [];
  const notations: MarkdownNotation[] = [];
  const add = (name: keyof typeof STANDARD, start: number, end: number, words: MarkdownSpan[] = [], refers: MarkdownNotation['refers'] = null, label = words[0] ?? null) =>
    notations.push({ name, title: STANDARD[name], start, end, words, label, refers });
  const address = (raw: string, start: number, from: number, href: string): MarkdownNotation['refers'] => {
    const at = raw.indexOf(href, from);
    return at < 0 ? { to: 'address', value: href, start, end: start + raw.length } : { to: 'address', value: href, start: start + at, end: start + at + href.length };
  };

  const visit = (each: readonly InlineToken[], from: number, end: number): number => {
    let cursor = from;
    for (const token of each) {
      const raw = token.raw ?? '';
      const start = source.indexOf(raw, cursor);
      if (raw === '' || start < 0 || start + raw.length > end) continue;
      cursor = start + raw.length;
      visitToken(token, raw, start);
    }
    return cursor;
  };
  const visitToken = (token: InlineToken, raw: string, start: number) => {
    const end = start + raw.length;
    // 글자로만 있는 표기는 문장 끝의 글에서 찾는다
    if (token.type === 'text' && !token.tokens) {
      const syntax = end === source.trimEnd().length || end === source.length ? syntaxOf('text', raw) : undefined;
      const found = syntax && new RegExp(syntax.inline!.pattern!.source, syntax.inline!.pattern!.flags).exec(raw);
      if (found) notations.push(notationOf(syntax, found[0].trimStart(), {}, end - found[0].trimStart().length));
      return void shown.push(...decoded(source, start, end));
    }
    // 안에 글을 감싸는 것(제안, 형광펜)은 표기가 아니라 서식이다
    const syntax = token.tokens?.length ? undefined : syntaxOf(token.type ?? '', raw);
    if (syntax) {
      const attributes = token.attributes ?? {};
      const visible = visibleSpans(syntax, raw, attributes, start);
      notations.push({ ...notationOf(syntax, raw, attributes, start), label: visible[0] ?? null });
      if (syntax.inline?.shows === 'raw') shown.push({ start, end, text: raw });
      else for (const span of visible) shown.push(...decoded(source, span.start, span.end));
      return;
    }
    switch (token.type) {
      case 'link': {
        if (!raw.startsWith('[')) {
          const bare = raw.startsWith('<') ? 1 : 0;
          shown.push({ start: start + bare, end: end - bare, text: raw.slice(bare, raw.length - bare) });
          return add('link', start, end, [], { to: 'address', value: token.href ?? raw, start: start + bare, end: end - bare }, { start: start + bare, end: end - bare });
        }
        const close = visit(token.tokens ?? [], start + 1, end);
        return add('link', start, end, [{ start: start + 1, end: close }], address(raw, start, close - start, token.href ?? ''));
      }
      case 'codespan': {
        const [, ticks, inner] = /^(`+)([\s\S]*)\1$/.exec(raw) ?? [null, '', raw];
        shown.push({ start: start + ticks.length, end: start + ticks.length + inner.length, text: inner });
        return add('code', start, end);
      }
      case 'image': {
        // `![이름|너비](주소 "캡션")`. 이름은 사람이 읽는 글이다
        const image = syntaxOf('inlineImage', raw);
        const label = /^!\[([^\]|]*)/.exec(raw)?.[1]?.length ?? 0;
        return void notations.push({ name: image?.name ?? 'image', title: image?.title ?? '이미지', start, end, words: [{ start: start + 2, end: start + 2 + label }], label: null, refers: address(raw, start, 2 + label, token.href ?? '') });
      }
      case 'escaped':
        return void shown.push({ start: end - 1, end, text: raw.at(-1)! });
      case 'br':
        return;
      default:
        if (token.tokens) {
          const inner = token.tokens.map((child) => child.raw ?? '').join('');
          return void visit(token.tokens, start + Math.max(0, raw.indexOf(inner)), end);
        }
        // 편집기가 모르는 것은 적힌 글자를 그대로 보인다
        shown.push({ start, end, text: raw });
        return add('html', start, end);
    }
  };
  visit(tokens, 0, source.length);
  return { shown, notations };
}

function notationOf(syntax: MarkdownSyntax, raw: string, attributes: Readonly<Record<string, unknown>>, start: number): MarkdownNotation {
  const { name, title, refers } = syntax;
  const spans = attributeSpans(raw, attributes, start);
  const value = refers && attributes[refers.by];
  const span = refers && spans.get(refers.by);
  return {
    name,
    title,
    start,
    end: start + raw.trimEnd().length,
    words: Object.entries(syntax.attributes ?? {}).flatMap(([key, { words }]) => (words && spans.get(key) ? [spans.get(key)!] : [])),
    label: null,
    refers: refers && typeof value === 'string' && value !== '' && span ? { to: refers.to, value, ...span } : null,
  };
}

/** 표기에서 본문의 글로 보이는 자리 */
function visibleSpans(syntax: MarkdownSyntax, raw: string, attributes: Readonly<Record<string, unknown>>, start: number): MarkdownSpan[] {
  const shows = syntax.inline?.shows ?? [];
  if (shows === 'raw') return [{ start, end: start + raw.length }];
  if (shows === 'inside') {
    const [, sign, inner] = /^([^\s\p{L}\p{N}]+)([\s\S]*)\1\s*$/u.exec(raw) ?? [];
    return sign === undefined ? [] : [{ start: start + sign.length, end: start + sign.length + inner!.length }];
  }
  const spans = attributeSpans(raw, attributes, start);
  return (typeof shows === 'function' ? shows(attributes) : shows).flatMap((key) => spans.get(key) ?? []);
}

/** 속성의 값이 적힌 자리. `키="값"`이 아니면(`[[문서#제목|글]]`) 앞에서부터 차례대로 찾는다 */
function attributeSpans(raw: string, attributes: Readonly<Record<string, unknown>>, start: number): Map<string, MarkdownSpan> {
  const spans = new Map<string, MarkdownSpan>();
  let cursor = 0;
  for (const match of raw.matchAll(/(?<=[\s{])([\w-]+)="([^"\n]*)"/g)) {
    const from = start + match.index + match[1]!.length + 2;
    if (match[1]! in attributes) spans.set(match[1]!, { start: from, end: from + match[2]!.length });
  }
  if (spans.size > 0) return spans;
  for (const [key, value] of Object.entries(attributes)) {
    if (typeof value !== 'string' || value === '') continue;
    const at = raw.indexOf(value, cursor);
    if (at < 0) continue;
    spans.set(key, { start: start + at, end: start + at + value.length });
    cursor = at + value.length;
  }
  return spans;
}

/** 문자 참조(`&amp;`)는 보이는 글자로. 나머지는 적힌 그대로 */
function decoded(source: string, start: number, end: number): ShownText[] {
  const pieces: ShownText[] = [];
  let from = start;
  const keep = (to: number) => to > from && pieces.push({ start: from, end: to, text: source.slice(from, to) });
  for (const match of source.slice(start, end).matchAll(/&(?:#\d+|\w+);/g)) {
    const text = decodeText(match[0]);
    if (text === match[0]) continue;
    keep(start + match.index);
    from = start + match.index + match[0].length;
    pieces.push({ start: start + match.index, end: from, text });
  }
  keep(end);
  return pieces;
}

/**
 * 가리키는 것을 문서를 열지 않고 훑어 찾는 규칙. `target`(태그면 `tag`)이라는 이름의 묶음에 값이 든다.
 * 많은 파일을 한꺼번에 훑는 색인이 쓴다. 저장 표기는 예시의 모양에서, 줄임 표기는 `typed`에서 만든다
 */
export function referencePatterns(all: readonly MarkdownSyntax[], to: SyntaxReference['to']): RegExp[] {
  const group = to === 'tag' ? 'tag' : 'target';
  // 문서 이름 뒤의 `#제목`은 문서가 아니다
  const value = `(?<${group}>[^"\\n${to === 'document' ? '#' : ''}]+)`;
  const rest = String.raw`(?:"[^"\n]*"|[^"\n`;
  return all.flatMap(({ example, refers }) => {
    if (refers?.to !== to) return [];
    const block = /^:::([\w-]+) \{/m.exec(example)?.[1];
    const inline = /\[([^\s\]="]+) [\w-]+="/.exec(example)?.[1];
    const stored = block ? [String.raw`^[ \t]*:::${block}[ \t]*\{${rest}}])*?\b${refers.by}="${value}`] : inline ? [String.raw`\[${inline}\s${rest}\]])*?\b${refers.by}="${value}`] : [];
    return [...stored.map((source) => new RegExp(source, 'gm')), ...(refers.typed ? [new RegExp(refers.typed.source, [...new Set(`${refers.typed.flags}gm`)].join(''))] : [])];
  });
}
