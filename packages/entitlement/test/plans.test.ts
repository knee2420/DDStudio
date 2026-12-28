import { describe, expect, it } from 'vitest';
import { CATALOG, withPlan } from '../dev/catalog';
import { createEntitlements, defineCatalog, type Catalog, type Policy } from '../src/index';
import { createFixedProvider } from '../src/providers/fixed/index';

async function on(plan: string, { catalog = CATALOG, policies = [] }: { catalog?: Catalog; policies?: Policy[] } = {}) {
  const provider = createFixedProvider({ plan, policies });
  const entitlements = createEntitlements({ catalog, provider });
  await entitlements.setSubject({ user: 'user-1', team: null });
  return Object.assign(entitlements, { provider });
}
const denialOf = (decision: { allowed: boolean }) => ('denial' in decision ? decision.denial : null);

describe('요금표', () => {
  it.each([
    ['free', 1, 'basic'],
    ['basic', 5, 'pro'],
    ['pro', 10, 'premium'],
  ])('%s는 볼트를 %i개까지 두고, 다음은 %s를 안내한다', async (plan, max, needs) => {
    const { checkLimit, maxOf } = await on(plan);
    expect(maxOf('vault.count')).toBe(max);
    expect(checkLimit('vault.count', max - 1).allowed).toBe(true);
    expect(denialOf(checkLimit('vault.count', max))).toEqual({ code: 'limit.reached', name: 'vault.count', used: max, max, needs });
  });
  it('프리미엄은 볼트 수에 제한이 없다', async () => {
    const { checkLimit, maxOf } = await on('premium');
    expect(maxOf('vault.count')).toBeNull();
    expect(checkLimit('vault.count', 100_000).allowed).toBe(true);
  });
  it.each(['ai', 'ai.edit', 'ai.parallel', 'marking', 'deck', 'comment', 'graph', 'model.acp'])('%s는 무료에서 막히고 베이직부터 된다', async (name) => {
    expect(denialOf((await on('free')).check(name))).toEqual({ code: 'plan.required', name, needs: 'basic' });
    for (const plan of ['basic', 'pro', 'premium']) expect((await on(plan)).check(name).allowed).toBe(true);
  });
  it.each(['model.api', 'model.hosted', 'model.hosted.high'])('%s는 프리미엄에서만 된다', async (name) => {
    for (const plan of ['free', 'basic', 'pro']) expect(denialOf((await on(plan)).check(name))).toEqual({ code: 'plan.required', name, needs: 'premium' });
    expect((await on('premium')).check(name).allowed).toBe(true);
  });
  it('문서 작업은 무료에서도 된다', async () => {
    const { check } = await on('free');
    expect(['doc.outline', 'doc.pdf', 'doc.ocr'].every((name) => check(name).allowed)).toBe(true);
  });
});

describe('이름표', () => {
  it('적지 않은 것은 위를 따르고, 가까이 적은 것이 이긴다', async () => {
    const catalog = withPlan('basic', (plan) => ({ ...plan, features: { ai: true, 'ai.source': false, 'ai.source.analyze': true } }));
    const { check } = await on('basic', { catalog });
    expect(check('ai.edit').allowed).toBe(true);
    expect(check('ai.source').allowed).toBe(false);
    expect(check('ai.source.analyze').allowed).toBe(true);
  });
  it('모르는 이름은 프리미엄에서도 막는다', async () => {
    const { check, checkLimit } = await on('premium');
    expect(denialOf(check('ai.typo'))).toEqual({ code: 'name.unknown', name: 'ai.typo' });
    expect(denialOf(check('constructor'))).toEqual({ code: 'name.unknown', name: 'constructor' });
    expect(denialOf(checkLimit('vault.typo', 0))).toEqual({ code: 'name.unknown', name: 'vault.typo' });
  });
  it('요금표에 적지 않은 개수는 0이다', async () => {
    const { checkLimit } = await on('free', { catalog: withPlan('free', (plan) => ({ ...plan, limits: {} })) });
    expect(checkLimit('vault.count', 0).allowed).toBe(false);
  });
  it('요금표에 잘못 적은 이름은 읽을 때 알아챈다', () => {
    expect(() => withPlan('free', (plan) => ({ ...plan, features: { 'ai.wep': true } }))).toThrow('ai.wep');
    expect(() => defineCatalog({ ...CATALOG, plans: [CATALOG.plans[0]!, CATALOG.plans[0]!] })).toThrow('두 번');
  });
});

describe('요금제가 내려갔을 때', () => {
  it('넘친 것은 그대로 두고 더하는 것만 막는다', async () => {
    const { checkLimit, provider, getView } = await on('pro');
    provider.set({ plan: 'free' });
    await expect.poll(() => getView().plan).toBe('free');
    expect(checkLimit('vault.count', 7, 0).allowed).toBe(true);
    expect(denialOf(checkLimit('vault.count', 7))).toMatchObject({ code: 'limit.reached', needs: 'pro' });
  });
  it('셀 수 없는 수는 받지 않는다', async () => {
    const { checkLimit } = await on('premium');
    for (const used of [Number.NaN, -1, 1.5]) expect(() => checkLimit('vault.count', used)).toThrow(RangeError);
  });
});

describe('팀 규칙', () => {
  it('막은 것과 그 아래를 함께 막고, 요금제를 안내하지 않는다', async () => {
    const { check } = await on('premium', { policies: [{ deny: ['ai.source'], limits: {} }] });
    expect(denialOf(check('ai.source.analyze'))).toEqual({ code: 'policy.denied', name: 'ai.source.analyze' });
    expect(check('ai').allowed).toBe(true);
  });
  it('겹치면 가장 좁은 것을 따르고, 넓히지는 못한다', async () => {
    const policies = [{ deny: [], limits: { 'vault.count': 8 } }, { deny: [], limits: { 'vault.count': 3 } }];
    expect((await on('premium', { policies })).maxOf('vault.count')).toBe(3);
    expect((await on('free', { policies })).maxOf('vault.count')).toBe(1);
  });
  it('무언가를 열려는 규칙은 통째로 받지 않는다', async () => {
    const { check, getView } = await on('premium', { policies: [{ deny: [], limits: {}, allow: ['ai'] } as Policy] });
    expect(getView()).toMatchObject({ plan: 'free', basis: 'base' });
    expect(check('ai').allowed).toBe(false);
  });
});
