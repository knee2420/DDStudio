import type { BackendUse, DayUsage, Tokens } from './agentBackends';

/** 이만큼의 날을 남긴다 */
const KEEP_DAYS = 31;

export function dayOf(time: number): string {
  const date = new Date(time);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}
export const NO_TOKENS: Tokens = { input: 0, output: 0, cached: 0, reasoning: 0 };
export const addTokens = (a: Tokens, b: Tokens): Tokens => ({ input: a.input + b.input, output: a.output + b.output, cached: a.cached + b.cached, reasoning: a.reasoning + b.reasoning });

/** 그날 쓴 것에 한 번을 더한다. 최근 날이 앞 */
export function addUse(days: readonly DayUsage[], { tokens, cost }: Pick<BackendUse, 'tokens' | 'cost'>, now: number): DayUsage[] {
  const day = dayOf(now);
  const today = days.find((each) => each.day === day) ?? { day, calls: 0, tokens: NO_TOKENS, cost: 0, unpricedCalls: 0 };
  const next: DayUsage = { day, calls: today.calls + 1, tokens: addTokens(today.tokens, tokens ?? NO_TOKENS), cost: today.cost + (cost ?? 0), unpricedCalls: today.unpricedCalls + (cost === null ? 1 : 0) };
  return [next, ...days.filter((each) => each.day !== day)].sort((a, b) => b.day.localeCompare(a.day)).slice(0, KEEP_DAYS);
}

/** 백만 토큰의 값으로 셈한다. 싸게 쳐 주는 캐시는 빼지 않아 실제보다 조금 많다 */
export const costOf = (tokens: Tokens, price: { input: number; output: number } | null): number | null =>
  price === null ? null : (tokens.input * price.input + (tokens.output + tokens.reasoning) * price.output) / 1_000_000;
