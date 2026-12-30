import type { FindHit, FindOptions, Uri } from 'contracts';
import type { MarkdownNotation } from 'editor-blocknote';
import { hashText } from '../../base/common/ids';
import { AppError } from '../../platform/ipc/common/appError';
import { readNotations } from './documentNotations';
import { headingBefore, readBlocks, readTextTree } from './documentText';
import { isMarkdown } from './editorRegistry';

/** 비워 두면 건너뛰는 종류. 코드, 링크 주소, 문서 링크, 인용, 속성, 그 밖의 표기(태그, 사람, 수식, 크기 값) */
export const SKIPPED_TYPES = ['code', 'link', 'documentLink', 'quote', 'properties', 'notation'] as const;
const REASONS: Readonly<Record<string, string>> = { code: '코드', link: '링크 주소', documentLink: '문서 링크', quote: '인용', properties: '문서 속성' };

/** 받침이 있을 때와 없을 때의 조사. 긴 것부터 맞춘다 */
const PAIRS: readonly (readonly [string, string])[] = [['이었', '였'], ['이라는', '라는'], ['이라고', '라고'], ['이라도', '라도'], ['이라면', '라면'], ['이랑', '랑'], ['이나', '나'], ['이라', '라'], ['으로', '로'], ['은', '는'], ['이', '가'], ['을', '를'], ['과', '와']];
/** 앞말이 무엇이든 모양이 같은 조사 */
const FIXED = '에게서는|에게서|에게는|에게도|에게|에서는|에서도|에서|에는|에도|에|의|도|만의|만을|만이|만|까지|부터|보다|처럼|마다|조차|밖에|께서|께|한테|하고|들의|들이|들은|들을|들에게|들과|들도|들|님의|님이|님은|님을|님께|님';
const PARTICLE = new RegExp(`^(?:${[...PAIRS.flat(), FIXED].join('|')}|이었다|였다|이다|입니다|이며|이고|이지만|인|로서|으로서|로써|으로써|로는|으로는|로의|으로의|로도|으로도)(?:는|도|만|의|요|써|서|다|던|습니다)?$`);
const LETTER = /[\p{L}\p{N}]/u;

/** 마지막 글자의 받침. 한글이 아니면 모른다. ㄹ은 「로」가 붙는다 */
function finalOf(word: string): 'none' | 'rieul' | 'other' | null {
  const code = word.trimEnd().charCodeAt(word.trimEnd().length - 1);
  if (/\d$/.test(word)) return { 0: 'other', 1: 'rieul', 2: 'none', 3: 'other', 4: 'none', 5: 'none', 6: 'other', 7: 'rieul', 8: 'rieul', 9: 'none' }[word.at(-1)!] as 'none' | 'rieul' | 'other';
  if (code < 0xac00 || code > 0xd7a3) return null;
  const final = (code - 0xac00) % 28;
  return final === 0 ? 'none' : final === 8 ? 'rieul' : 'other';
}
/** 바꿀 말에 맞춘 조사. 그대로면 null */
export function matchParticle(replacement: string, tail: string): { from: string; to: string } | null {
  const final = finalOf(replacement);
  if (final === null) return null;
  for (const [closed, open] of PAIRS) {
    const from = tail.startsWith(closed) ? closed : tail.startsWith(open) ? open : null;
    if (from === null) continue;
    const to = final === 'none' || (final === 'rieul' && closed === '으로') ? open : closed;
    return to === from ? null : { from, to };
  }
  return null;
}

/** 찾은 글이 글이 아니라 표기에 걸렸으면 그 종류와 이름. 무엇이 표기인지는 그 문서의 편집기가 안다 */
function notationAt(notations: readonly MarkdownNotation[], start: number, end: number): { type: string; title: string } | null {
  const own = notations.findLast((each) => each.start < end && start < each.end && !each.words.some((span) => span.start <= start && end <= span.end));
  if (!own) return null;
  const { name, title, refers } = own;
  if (name === 'code') return { type: 'code', title };
  if (refers?.to === 'document') return { type: 'documentLink', title };
  const isAddress = name === 'link' || name === 'linkDefinition' || (refers?.to === 'address' && refers.start < end && start < refers.end);
  return { type: isAddress ? 'link' : 'notation', title };
}

const escape = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
const MAX_HITS = 5000;

/** 문서에서 모두 찾아, 바꿀 곳과 건너뛸 곳과 애매한 곳으로 가른다. 규칙으로만 가르고 뜻은 보지 않는다 */
export function findInDocument(uri: Uri, text: string, find: FindOptions, { skip = SKIPPED_TYPES, within = null }: { skip?: readonly string[]; within?: ReadonlySet<string> | null } = {}): FindHit[] {
  let pattern: RegExp;
  try {
    pattern = new RegExp(find.regex ? find.text : escape(find.text), `gu${find.matchCase ? '' : 'i'}`);
  } catch (error) {
    throw new AppError('invalid', '찾을 말이 정규식으로 맞지 않습니다', { cause: error });
  }
  const blocks = readBlocks(uri, text);
  const notations = isMarkdown(uri) ? readNotations(uri, text) : [];
  const places = new Map(isMarkdown(uri) ? readTextTree(uri, text).map((block) => [block.nodeId, block]) : []);
  const hits: FindHit[] = [];
  for (const block of blocks) {
    if (within && !within.has(block.nodeId)) continue;
    const place = places.get(block.nodeId);
    // 블록을 담는 것은 원문 대신 머리글만 온다. 제목이 아니면 번호나 너비다
    const isHead = place !== undefined && !place.text.startsWith(block.text);
    const inner = isHead ? [] : !place ? readNotations(uri, block.text) : notations.filter((each) => each.start < place.end && place.start < each.end);
    const seen = new Map<string, { nth: number; until: number }>();
    for (const match of block.text.matchAll(pattern)) {
      if (match[0] === '') continue;
      const start = match.index;
      const end = start + match[0].length;
      const tail = /^[\p{L}\p{N}]*/u.exec(block.text.slice(end))![0];
      const joinedBefore = LETTER.test(match[0][0]!) && LETTER.test(block.text[start - 1] ?? '');
      const joinedAfter = LETTER.test(match[0].at(-1)!) && tail !== '' && !PARTICLE.test(tail);
      if (find.wholeWord && (joinedBefore || joinedAfter)) continue;
      const notation = isHead && block.options['title'] !== block.text ? { type: 'notation', title: '블록의 속성' } : notationAt(inner, (place?.start ?? 0) + start, (place?.start ?? 0) + end);
      const nodeType = notation?.type ?? block.type;

      const base = find.replacement === null ? null : find.regex ? match[0].replace(new RegExp(pattern.source, pattern.flags.replace('g', '')), find.replacement) : find.replacement;
      const particle = base !== null && base !== '' && !joinedAfter && tail !== '' ? matchParticle(base, tail) : null;
      const found = match[0] + (particle?.from ?? '');
      // 고칠 때는 「이 블록에서 이 글의 몇 번째」로 가리킨다
      const before = seen.get(found) ?? { nth: 0, until: 0 };
      let { nth } = before;
      for (let at = block.text.indexOf(found, before.until); at >= 0 && at <= start; at = block.text.indexOf(found, at + 1)) nth += 1;
      seen.set(found, { nth, until: start + 1 });

      const skipped = skip.includes(nodeType);
      hits.push({
        hitId: `hit_${hashText(`${uri}\n${block.nodeId}\n${start}\n${found}`)}`,
        target: { uri, sourceId: null, snapshotId: null, anchor: { kind: 'node', nodeId: block.nodeId, range: { start, end: start + found.length } }, label: headingBefore(blocks, block.nodeId) ?? block.text.slice(0, 40) },
        nodeType,
        before: block.text.slice(Math.max(0, start - 30), start),
        text: found,
        after: block.text.slice(start + found.length, start + found.length + 30),
        nth,
        group: skipped ? 'skip' : joinedBefore || joinedAfter ? 'unsure' : 'change',
        reason: skipped ? (REASONS[nodeType] ?? notation?.title ?? nodeType) : joinedBefore || joinedAfter ? '앞뒤로 이어진 낱말' : null,
        replacement: base === null ? null : base + (particle?.to ?? ''),
      });
      if (hits.length >= MAX_HITS) return hits;
    }
  }
  return hits;
}
