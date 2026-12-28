import type { EntitlementProvider, Policy } from '../../contract/provider';

export interface FixedOptions {
  plan: string;
  policies?: readonly Policy[];
  now?: () => number;
}

/** 정해 둔 요금제를 준다. 서버가 없는 동안과 개발·시험에서 등급을 바꿔 볼 때 쓴다 */
export function createFixedProvider({ plan, policies = [], now = Date.now }: FixedOptions) {
  const listeners = new Set<() => void>();
  let state = { plan, policies };
  return {
    id: 'fixed',
    load: async (subject) => ({ grant: { subject, plan: state.plan, policies: [...state.policies], issuedAt: now(), validUntil: null } }),
    onDidChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set(change: Partial<typeof state>): void {
      state = { ...state, ...change };
      for (const listener of [...listeners]) listener();
    },
  } satisfies EntitlementProvider & { set(change: Partial<typeof state>): void };
}
export type FixedProvider = ReturnType<typeof createFixedProvider>;
