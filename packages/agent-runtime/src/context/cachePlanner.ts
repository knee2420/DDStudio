import type { ContextCachePlan, ResolvedContextEntry } from '../contract/context';

/** 안정된 접두사(System · Rules · Pinned Docs)와 변동 접미사를 분리해 프롬프트 캐시 효율을 계산한다 */
export function planPromptCache(entries: readonly ResolvedContextEntry[]): ContextCachePlan {
  const active = entries.filter((entry) => entry.status !== 'dropped');
  const stableEntries = active.filter((entry) => entry.stable);
  const volatileEntries = active.filter((entry) => !entry.stable);

  const stablePrefixTokens = stableEntries.reduce((sum, e) => sum + e.tokens, 0);
  const volatileSuffixTokens = volatileEntries.reduce((sum, e) => sum + e.tokens, 0);
  const total = stablePrefixTokens + volatileSuffixTokens;

  return {
    stablePrefixTokens,
    volatileSuffixTokens,
    estimatedCacheRatio: total > 0 ? Number((stablePrefixTokens / total).toFixed(3)) : 0,
    stableIds: stableEntries.map((e) => e.id),
    volatileIds: volatileEntries.map((e) => e.id),
  };
}
