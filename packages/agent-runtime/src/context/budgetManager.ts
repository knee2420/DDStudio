import type { ContextBudget, ResolvedContextEntry } from '../contract/context';

/** 한국어·영문 혼합 텍스트의 대략적 토큰 수 추정 (외부 토크나이저 없이 결정적 계산) */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    units += text.charCodeAt(i) > 0x7f ? 0.65 : 0.28;
  }
  return Math.max(1, Math.ceil(units));
}

export function truncateToTokenBudget(text: string, maxTokens: number): string {
  if (maxTokens <= 0) return '';
  if (estimateTokens(text) <= maxTokens) return text;
  const approxChars = Math.max(16, Math.floor(maxTokens * 2.1));
  return `${text.slice(0, approxChars)}\n... [컨텍스트 예산 초과로 일부 생략됨]`;
}

export interface BudgetCandidate {
  id: string;
  kind: string;
  role: ResolvedContextEntry['role'];
  title: string;
  priority: number;
  pinned: boolean;
  stable: boolean;
  content: string;
}

export function allocateContextBudget(
  candidates: readonly BudgetCandidate[],
  budget: ContextBudget,
): { entries: ResolvedContextEntry[]; usedTokens: number; availableTokens: number; droppedIds: string[] } {
  const availableTokens = Math.max(0, budget.maxTokens - budget.reserveOutputTokens);
  // pinned 최우선 → stable 우선 → priority 높은 순
  const ordered = [...candidates].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.stable !== b.stable) return a.stable ? -1 : 1;
    return 0;
  });

  let usedTokens = 0;
  const entries: ResolvedContextEntry[] = [];
  const droppedIds: string[] = [];

  for (const item of ordered) {
    const originalTokens = estimateTokens(item.content);
    const remaining = availableTokens - usedTokens;

    if (remaining <= 0) {
      droppedIds.push(item.id);
      entries.push({
        id: item.id,
        kind: item.kind,
        role: item.role,
        title: item.title,
        priority: item.priority,
        status: 'dropped',
        tokens: 0,
        originalTokens,
        stable: item.stable,
        content: '',
        reason: '예산 소진으로 제외',
      });
      continue;
    }

    if (originalTokens <= remaining) {
      usedTokens += originalTokens;
      entries.push({
        id: item.id,
        kind: item.kind,
        role: item.role,
        title: item.title,
        priority: item.priority,
        status: 'included',
        tokens: originalTokens,
        originalTokens,
        stable: item.stable,
        content: item.content,
      });
      continue;
    }

    // pinned 항목이거나 남은 예산이 최소 24 토큰 이상이면 잘라서 포함
    if (item.pinned || remaining >= 24) {
      const clipped = truncateToTokenBudget(item.content, remaining);
      const clippedTokens = estimateTokens(clipped);
      usedTokens += clippedTokens;
      entries.push({
        id: item.id,
        kind: item.kind,
        role: item.role,
        title: item.title,
        priority: item.priority,
        status: 'truncated',
        tokens: clippedTokens,
        originalTokens,
        stable: item.stable,
        content: clipped,
        reason: `예산 제한(${remaining} tok)에 맞춰 축약`,
      });
    } else {
      droppedIds.push(item.id);
      entries.push({
        id: item.id,
        kind: item.kind,
        role: item.role,
        title: item.title,
        priority: item.priority,
        status: 'dropped',
        tokens: 0,
        originalTokens,
        stable: item.stable,
        content: '',
        reason: `남은 예산 부족(${remaining} tok < ${originalTokens} tok)`,
      });
    }
  }

  return { entries, usedTokens, availableTokens, droppedIds };
}
