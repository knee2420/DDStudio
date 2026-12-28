import type { HistoryTurn } from '../contract/context';
import { estimateTokens } from './budgetManager';

export interface CompactionOptions {
  maxHistoryTokens: number;
  /** 최근 N개 턴은 압축하지 않고 원문 유지 */
  keepRecentTurns?: number;
  /** 오래된 턴의 추론(thought) 텍스트 제거 */
  pruneThoughts?: boolean;
  /** 커스텀 요약기 (없으면 결정적 핵심 발췌 요약 사용) */
  summarize?: (dropped: readonly HistoryTurn[]) => Promise<string> | string;
}

export interface CompactionResult {
  turns: HistoryTurn[];
  compactedCount: number;
  summaryText: string | null;
  tokensBefore: number;
  tokensAfter: number;
}

const turnTokens = (turn: HistoryTurn) => estimateTokens(turn.text) + (turn.thought ? estimateTokens(turn.thought) : 0);

export async function compactHistory(history: readonly HistoryTurn[], options: CompactionOptions): Promise<CompactionResult> {
  const { maxHistoryTokens, keepRecentTurns = 4, pruneThoughts = true } = options;
  const tokensBefore = history.reduce((sum, turn) => sum + turnTokens(turn), 0);

  // 1단계: 오래된 턴의 thought 가지치기 (ADK TrajectoryThoughtPruningCompactor 대응)
  const pruned = history.map((turn, idx) => {
    const isRecent = idx >= history.length - keepRecentTurns;
    if (!isRecent && pruneThoughts && turn.thought) {
      return { ...turn, thought: undefined };
    }
    return turn;
  });

  let currentTokens = pruned.reduce((sum, turn) => sum + turnTokens(turn), 0);
  if (currentTokens <= maxHistoryTokens || pruned.length <= keepRecentTurns) {
    return { turns: pruned, compactedCount: 0, summaryText: null, tokensBefore, tokensAfter: currentTokens };
  }

  // 2단계: anchored 턴과 최근 턴을 보존하고 나머지 오래된 턴을 요약 압축
  const splitIndex = Math.max(0, pruned.length - keepRecentTurns);
  const head = pruned.slice(0, splitIndex);
  const tail = pruned.slice(splitIndex);

  const anchored = head.filter((t) => t.anchored);
  const compactable = head.filter((t) => !t.anchored);
  if (compactable.length === 0) {
    return { turns: pruned, compactedCount: 0, summaryText: null, tokensBefore, tokensAfter: currentTokens };
  }

  const summaryText = options.summarize
    ? await options.summarize(compactable)
    : `[이전 대화 ${compactable.length}개 턴 요약]\n${compactable
        .map((t) => `- (${t.role}) ${t.text.slice(0, 72)}${t.text.length > 72 ? '…' : ''}`)
        .join('\n')}`;

  const summaryTurn: HistoryTurn = {
    id: `compacted-${compactable.length}`,
    role: 'assistant',
    text: summaryText,
    anchored: true,
  };

  const turns = [...anchored, summaryTurn, ...tail];
  currentTokens = turns.reduce((sum, turn) => sum + turnTokens(turn), 0);
  return {
    turns,
    compactedCount: compactable.length,
    summaryText,
    tokensBefore,
    tokensAfter: currentTokens,
  };
}
