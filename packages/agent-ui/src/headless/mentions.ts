export const MAX_MENTION_RESULTS = 50;

export interface SearchableMention {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
}

export interface IndexedMention<T extends SearchableMention> {
  readonly item: T;
  readonly lowerLabel: string;
  readonly lowerDesc: string;
}

/** 검색할 때마다 소문자 변환을 되풀이하지 않도록 미리 정리해 둔다 */
export function indexMentions<T extends SearchableMention>(items: readonly T[]): IndexedMention<T>[] {
  return items.map((item) => ({
    item,
    lowerLabel: item.label.toLowerCase(),
    lowerDesc: (item.description ?? '').toLowerCase(),
  }));
}

/**
 * `@` 팝오버 후보를 우선순위에 따라 최대 `limit`개까지 고른다.
 * - 빈 검색어: 미리 정렬된 앞쪽 `limit`개를 O(1) 슬라이스로 돌려준다.
 * - 검색어가 있을 때: 이름 정확 일치 → 이름 앞글자 일치 → 이름 부분 일치 → 경로 일치 순.
 *   같은 등급 안에서는 원래 입력 순서(활성/열린/최근 문서 우선)를 유지한다.
 */
export function searchMentions<T extends SearchableMention>(
  indexed: readonly IndexedMention<T>[],
  query: string,
  limit = MAX_MENTION_RESULTS,
): T[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return indexed.slice(0, limit).map((entry) => entry.item);

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const buckets: [T[], T[], T[], T[]] = [[], [], [], []];

  if (tokens.length === 1) {
    const token = tokens[0]!;
    for (const { item, lowerLabel, lowerDesc } of indexed) {
      if (lowerLabel === token) buckets[0].push(item);
      else if (lowerLabel.startsWith(token)) buckets[1].push(item);
      else if (lowerLabel.includes(token)) buckets[2].push(item);
      else if (lowerDesc.includes(token)) buckets[3].push(item);
    }
  } else {
    const first = tokens[0]!;
    for (const { item, lowerLabel, lowerDesc } of indexed) {
      let allInLabel = true;
      let matched = true;
      for (const token of tokens) {
        const inLabel = lowerLabel.includes(token);
        if (!inLabel) {
          allInLabel = false;
          if (!lowerDesc.includes(token)) {
            matched = false;
            break;
          }
        }
      }
      if (!matched) continue;
      if (allInLabel && lowerLabel.startsWith(first)) buckets[0].push(item);
      else if (allInLabel) buckets[1].push(item);
      else if (lowerLabel.includes(first)) buckets[2].push(item);
      else buckets[3].push(item);
    }
  }

  const out: T[] = [];
  for (const bucket of buckets) {
    for (const item of bucket) {
      out.push(item);
      if (out.length >= limit) return out;
    }
  }
  return out;
}
