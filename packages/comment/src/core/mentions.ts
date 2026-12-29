import type { Mention, Mentionable } from '../contract/types';

const namesOf = ({ name, aliases = [] }: Mentionable): readonly string[] => [name, ...aliases];

/** `@이름`이 부르는 것. 빈칸이 든 이름도 알아보고, 겹치면 긴 이름이 이긴다 */
export function findMentions<T extends Mentionable>(text: string, known: readonly T[]): Mention<T>[] {
  const names = known.flatMap((who) => namesOf(who).map((name) => ({ who, name: name.toLowerCase() }))).sort((a, b) => b.name.length - a.name.length);
  const lower = text.toLowerCase();
  const found: Mention<T>[] = [];
  for (let at = lower.indexOf('@'); at >= 0; at = lower.indexOf('@', at + 1)) {
    // 메일 주소는 부르는 것이 아니다
    if (at > 0 && /[\w.]/.test(text[at - 1]!)) continue;
    const match = names.find(({ name }) => lower.startsWith(name, at + 1));
    if (match) found.push({ who: match.who, start: at, end: at + 1 + match.name.length });
  }
  return found;
}

/** 커서 앞에 치고 있는 `@말`. 치고 있지 않으면 null */
export function mentionQuery(text: string, cursor: number): { query: string; start: number } | null {
  const found = /(?:^|[\s([{])@([^@\n]{0,24})$/.exec(text.slice(0, cursor));
  return found ? { query: found[1]!, start: cursor - found[1]!.length - 1 } : null;
}

/** 치고 있는 말에 맞는 것. 앞부분이 맞는 것이 먼저다 */
export function matchMentions<T extends Mentionable>(query: string, known: readonly T[]): T[] {
  const wanted = query.trim().toLowerCase();
  const rank = (who: T) => Math.min(...namesOf(who).map((name) => { const at = name.toLowerCase().indexOf(wanted); return at < 0 ? Infinity : at; }));
  return known.map((who) => ({ who, at: rank(who) })).filter(({ at }) => at < Infinity).sort((a, b) => a.at - b.at).map(({ who }) => who);
}

/** 고른 이름으로 바꾼 글과 그 뒤의 커서 자리 */
export function completeMention(text: string, cursor: number, name: string): { text: string; cursor: number } {
  const start = mentionQuery(text, cursor)?.start ?? cursor;
  const inserted = `@${name} `;
  return { text: text.slice(0, start) + inserted + text.slice(cursor).replace(/^ /, ''), cursor: start + inserted.length };
}
