import type { PaletteItem, PaletteProvider, SearchMatch, SearchQuery, TextRange } from './types';

/** macOS는 파일 이름의 한글을 자모로 풀어 두므로 합쳐서 견준다 */
const fold = (text: string) => text.normalize('NFC').toLowerCase();

/** 낱말이 모두 들어 있으면 자리를, 아니면 글자가 순서대로 흩어져 있는지 본다. 자리는 NFC 글 기준 */
function matchLabel(query: string, label: string): { score: number; ranges: TextRange[] } | null {
  const text = fold(label);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const at = words.map((word) => text.indexOf(word));
  if (at.every((index) => index >= 0)) {
    const first = Math.min(...at);
    const score = first === 0 ? 0 : /[\s/._-]/.test(text[first - 1]!) ? 1 : 2;
    return { score, ranges: mergeRanges(words.map((word, i) => [at[i]!, at[i]! + word.length])) };
  }
  const ranges: TextRange[] = [];
  let from = 0;
  for (const char of words.join('')) {
    const index = text.indexOf(char, from);
    if (index < 0) return null;
    ranges.push([index, index + char.length]);
    from = index + char.length;
  }
  return { score: 4, ranges: mergeRanges(ranges) };
}

function mergeRanges(ranges: readonly TextRange[]): TextRange[] {
  const merged: [number, number][] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** 이름에서 강조할 자리. 이름이 아니라 설명이나 숨은 말에 걸렸으면 비어 있다 */
export function highlightLabel(query: string, label: string): TextRange[] {
  return query.trim() ? (matchLabel(query, label)?.ranges ?? []) : [];
}

/** 검색어에 맞는 항목을 잘 맞는 순서로. 검색어가 비면 그대로 돌려준다 */
export function rankItems<T extends PaletteItem>(query: string, items: readonly T[], limit = 200): T[] {
  if (!query.trim()) return items.slice(0, limit);
  const words = fold(query).split(/\s+/).filter(Boolean);
  return items
    .flatMap((item, index) => {
      const inLabel = matchLabel(query, item.label);
      if (inLabel) return [{ item, index, score: inLabel.score }];
      const hidden = fold([item.label, item.detail ?? '', ...(item.keywords ?? [])].join(' '));
      return words.every((word) => hidden.includes(word)) ? [{ item, index, score: 3 }] : [];
    })
    .sort((a, b) => a.score - b.score || a.item.label.length - b.item.label.length || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}

/** 이미 가지고 있는 목록(명령 등)으로 팔레트를 만든다. items는 열거나 입력할 때마다 다시 부른다 */
export function createListProvider<T extends PaletteItem>(options: {
  prefix: string;
  placeholder?: string;
  items: () => readonly T[];
  run: (item: T) => void | Promise<void>;
}): PaletteProvider {
  return {
    prefix: options.prefix,
    placeholder: options.placeholder,
    getItems: (query) => rankItems(query, options.items()),
    run: (item) => options.run(item as T),
  };
}

const PREVIEW_BEFORE = 40;
const PREVIEW_LENGTH = 240;

/** 글 하나에서 검색어가 있는 줄을 찾는다. 긴 줄은 맞은 자리 둘레만 남긴다 */
export function findInText(content: string, query: SearchQuery, limit = Infinity): SearchMatch[] {
  const prepare = (text: string) => {
    const composed = text.normalize('NFC');
    if (query.caseSensitive) return composed;
    // 소문자로 바꿀 때 길이가 달라지는 글자(İ)는 그대로 둬야 자리가 밀리지 않는다
    return Array.from(composed, (char) => (char.toLowerCase().length === char.length ? char.toLowerCase() : char)).join('');
  };
  const needle = prepare(query.text);
  if (!needle) return [];
  const found: SearchMatch[] = [];
  for (const [index, raw] of content.split(/\r\n|\r|\n/).entries()) {
    const line = prepare(raw);
    const ranges: TextRange[] = [];
    for (let at = line.indexOf(needle); at >= 0; at = line.indexOf(needle, at + needle.length)) ranges.push([at, at + needle.length]);
    if (ranges.length === 0) continue;
    const start = ranges[0]![0] > PREVIEW_BEFORE * 2 ? ranges[0]![0] - PREVIEW_BEFORE : 0;
    const end = start + Math.max(PREVIEW_LENGTH, ranges[0]![1] - start);
    found.push({
      line: index + 1,
      text: raw.normalize('NFC').slice(start, end),
      ranges: ranges.filter((range) => range[1] <= end).map((range) => [range[0] - start, range[1] - start] as const),
    });
    if (found.length >= limit) break;
  }
  return found;
}
