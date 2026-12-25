import type { ContextBudget, ContextItem, ContextPack, ContextResolver, HistoryTurn } from '../contract/context';
import { allocateContextBudget, type BudgetCandidate } from './budgetManager';
import { planPromptCache } from './cachePlanner';
import { compactHistory } from './compaction';
import { createContextRegistry, type ContextRegistry } from './contextRegistry';

export interface AssembleContextInput {
  systemPrompt?: string;
  items: readonly ContextItem[];
  history?: readonly HistoryTurn[];
  budget: ContextBudget;
  keepRecentTurns?: number;
  signal?: AbortSignal;
}

export function createContextManager(initialResolvers: readonly ContextResolver[] = []) {
  const registry: ContextRegistry = createContextRegistry(initialResolvers);

  return {
    registry,
    registerResolver: registry.register,
    listResolvers: registry.list,
    async assemble(input: AssembleContextInput): Promise<ContextPack> {
      const { systemPrompt, items, history = [], budget, keepRecentTurns = 4, signal } = input;
      const candidates: BudgetCandidate[] = [];

      if (systemPrompt) {
        candidates.push({
          id: '__system__',
          kind: 'system',
          role: 'system',
          title: 'System Instruction',
          priority: 100,
          pinned: true,
          stable: true,
          content: systemPrompt,
        });
      }

      // 1. 등록된 ContextResolver 플러그인으로 각 kind를 병렬 해석
      const resolvedItems = await Promise.all(
        items.map(async (item) => {
          const result = await registry.resolve(item, signal);
          return { item, result };
        }),
      );

      for (const { item, result } of resolvedItems) {
        candidates.push({
          id: item.id,
          kind: item.kind,
          role: item.role,
          title: item.title,
          priority: item.priority,
          pinned: Boolean(item.pinned),
          stable: item.stable ?? (item.role === 'rule' || item.role === 'system' || Boolean(item.pinned)),
          content: `### [${item.role.toUpperCase()} · ${item.kind}] ${item.title}${item.uri ? ` (${item.uri})` : ''}\n${result.content}`,
        });
      }

      // 2. 대화 이력 압축 (Compaction)
      const historyRatio = budget.ratios?.history ?? 0.3;
      const historyBudget = Math.max(128, Math.floor((budget.maxTokens - budget.reserveOutputTokens) * historyRatio));
      const compacted = await compactHistory(history, { maxHistoryTokens: historyBudget, keepRecentTurns });

      if (compacted.turns.length > 0) {
        const renderedHistory = compacted.turns.map((turn) => `[${turn.role}] ${turn.text}`).join('\n');
        candidates.push({
          id: '__history__',
          kind: 'history',
          role: 'reference',
          title: `대화 이력 (${compacted.turns.length}턴${compacted.compactedCount > 0 ? `, ${compacted.compactedCount}턴 압축됨` : ''})`,
          priority: 75,
          pinned: false,
          stable: false,
          content: renderedHistory,
        });
      }

      // 3. 토큰 예산 배분 및 축약/제외 판정
      const allocation = allocateContextBudget(candidates, budget);
      const cachePlan = planPromptCache(allocation.entries);

      // 4. 프롬프트 캐시 친화적 순서(안정 접두사 먼저 → 변동 접미사 나중)로 렌더링
      const included = allocation.entries.filter((e) => e.status !== 'dropped');
      const stableEntries = included.filter((e) => e.stable);
      const volatileEntries = included.filter((e) => !e.stable);

      const renderedSystem = stableEntries.map((e) => e.content).join('\n\n');
      const renderedContext = volatileEntries.map((e) => e.content).join('\n\n');

      return {
        totalTokens: allocation.usedTokens,
        budgetTokens: allocation.availableTokens,
        entries: allocation.entries,
        cachePlan,
        compactedHistoryCount: compacted.compactedCount,
        droppedIds: allocation.droppedIds,
        renderedSystem,
        renderedContext,
      };
    },
  };
}
export type ContextManager = ReturnType<typeof createContextManager>;
