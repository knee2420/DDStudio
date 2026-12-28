import type { Catalog, Plan } from '../contract/catalog';
import { ALLOWED, deny, type Decision } from '../contract/decision';
import { Grant, isSameSubject, type EntitlementProvider, type IssuedGrant, type ReceiptStore, type Subject } from '../contract/provider';
import { leaseOf } from './lease';
import { decideLimit, effectiveMax } from './limits';
import { isDenied } from './narrow';
import { hasFeature, lowestPlan } from './resolve';

export interface EntitlementsOptions {
  catalog: Catalog;
  provider: EntitlementProvider;
  receipts?: ReceiptStore;
  /** 기한이 지나고도 봐주는 시간 */
  graceMs?: number;
  now?: () => number;
}

export interface EntitlementsView {
  subject: Subject | null;
  /** 지금 판정에 쓰는 요금제 */
  plan: string;
  /** base: 바탕 요금제. 로그인하지 않았거나, 아직 모르거나, 더는 믿을 수 없다 */
  basis: 'base' | 'fresh' | 'grace';
  /** 봐주는 것까지 끝나는 때 */
  until: number | null;
  isLoading: boolean;
  /** 마지막으로 물었을 때 실패한 까닭 */
  error: unknown;
}

const DAY_MS = 24 * 60 * 60_000;

/** 된다/안 된다를 답한다. 막는 일은 그 자원을 맡은 쪽이 한다 */
export function createEntitlements({ catalog, provider, receipts, graceMs = 7 * DAY_MS, now = Date.now }: EntitlementsOptions) {
  const base = catalog.plans[0]!;
  const listeners = new Set<() => void>();
  let subject: Subject | null = null;
  let grant: Grant | null = null;
  let error: unknown = null;
  let loading: AbortController | null = null;
  let isDisposed = false;
  const announce = () => {
    for (const listener of [...listeners]) listener();
  };

  /** 물을 때마다 기한을 본다. 켜 둔 채로 기한이 지나도 풀려 있지 않는다 */
  function current(): { plan: Plan; policies: Grant['policies']; basis: EntitlementsView['basis'] } {
    const plan = grant && catalog.plans.find(({ id }) => id === grant!.plan);
    // 팀이 막아 둔 것은 기한이 지났다고 풀리지 않는다
    const policies = grant?.policies ?? [];
    if (!grant || !plan) return { plan: base, policies, basis: 'base' };
    const lease = leaseOf(grant, now(), graceMs);
    return lease === 'expired' ? { plan: base, policies, basis: 'base' } : { plan, policies, basis: lease };
  }

  function accept(input: unknown, wanted: Subject): Grant {
    const checked = Grant.parse(input);
    if (!isSameSubject(checked.subject, wanted)) throw new Error('다른 사람의 권한이 왔다');
    if (!catalog.plans.some(({ id }) => id === checked.plan)) throw new Error(`모르는 요금제: ${checked.plan}`);
    return checked;
  }

  async function restore(wanted: Subject): Promise<Grant | null> {
    try {
      const receipt = provider.restore && (await receipts?.read());
      return receipt ? accept(await provider.restore!(receipt), wanted) : null;
    } catch {
      return null;
    }
  }

  async function refresh(): Promise<void> {
    if (!subject || isDisposed) return;
    loading?.abort();
    const mine = (loading = new AbortController());
    const wanted = subject;
    const isStale = () => loading !== mine;
    announce();
    let issued: IssuedGrant | null = null;
    let failure: unknown = null;
    try {
      issued = await provider.load(wanted, mine.signal);
      issued = { ...issued, grant: accept(issued.grant, wanted) };
    } catch (cause) {
      issued = null;
      failure = cause;
    }
    if (isStale()) return;
    if (issued) {
      grant = issued.grant;
      // 간직하지 못해도 지금 쓰는 데는 지장이 없다
      if (issued.receipt) await receipts?.write(issued.receipt).catch(() => undefined);
    } else if (!grant) {
      const restored = await restore(wanted);
      if (isStale()) return;
      grant = restored;
    }
    if (isStale()) return;
    error = failure;
    loading = null;
    announce();
  }

  const stopListening = provider.onDidChange?.(() => void refresh());

  return {
    /** 누가 쓰는지 알린다. 사람이 바뀌면 앞사람의 권한은 바로 버린다 */
    async setSubject(next: Subject | null): Promise<void> {
      if (next && subject && isSameSubject(next, subject)) return refresh();
      loading?.abort();
      loading = null;
      const isLeaving = next === null && subject !== null;
      [subject, grant, error] = [next, null, null];
      if (next) return refresh();
      announce();
      if (isLeaving) await receipts?.clear().catch(() => undefined);
    },
    /** 다시 묻는다. 실패하면 알던 것을 기한까지 쓴다 */
    refresh,

    check(name: string): Decision {
      if (!catalog.features.includes(name)) return deny({ code: 'name.unknown', name });
      const { plan, policies } = current();
      if (isDenied(policies, name)) return deny({ code: 'policy.denied', name });
      if (hasFeature(plan, name)) return ALLOWED;
      return deny({ code: 'plan.required', name, needs: lowestPlan(catalog, (each) => hasFeature(each, name)) });
    },
    /** used개가 있을 때 add개를 더해도 되는가 */
    checkLimit(name: string, used: number, add = 1): Decision {
      const { plan, policies } = current();
      return decideLimit(catalog, plan, policies, name, used, add);
    },
    /** 가질 수 있는 수. null은 제한 없음 */
    maxOf(name: string): number | null {
      const { plan, policies } = current();
      return effectiveMax(plan, policies, name);
    },

    getView(): EntitlementsView {
      const { plan, basis } = current();
      return { subject, plan: plan.id, basis, until: basis === 'base' || !grant || grant.validUntil === null ? null : grant.validUntil + graceMs, isLoading: loading !== null, error };
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose(): void {
      isDisposed = true;
      loading?.abort();
      loading = null;
      stopListening?.();
      listeners.clear();
    },
  };
}
export type Entitlements = ReturnType<typeof createEntitlements>;
