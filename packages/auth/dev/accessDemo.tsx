import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { createEntitlements, defineCatalog, type Denial } from 'entitlement';
import { createFixedProvider } from 'entitlement/providers/fixed';
import { createPipeline } from 'pipeline';
import { useSyncExternalStore } from 'react';
import { createAuthSession } from '../src/index';
import { createLocalProvider } from '../src/providers/local/index';
import { PEOPLE } from './people';
import { Who } from './sessionDemo';
import { Changing } from './store';

const PLAN = { free: '무료', basic: '베이직', premium: '프리미엄' } as const;
type PlanId = keyof typeof PLAN;
const CATALOG = defineCatalog({
  features: ['ai', 'model.acp', 'model.api'],
  limits: [],
  plans: [
    { id: 'free', features: {}, limits: {} },
    { id: 'basic', features: { ai: true, 'model.acp': true }, limits: {} },
    { id: 'premium', features: { ai: true, 'model.acp': true, 'model.api': true }, limits: {} },
  ],
});
interface Ask {
  model: 'model.acp' | 'model.api';
}
/** 막힌 자리에서 바로 할 수 있는 일 */
type Way = { label: string; go: () => Promise<void> };

/** 앱이 두 패키지를 잇는 모습. 둘은 서로를 모르고, 여기서만 만난다 */
export class AccessDemo extends Changing {
  readonly auth;
  readonly entitlements;
  private readonly plans = createFixedProvider({ plan: 'free' });
  private readonly pipeline;
  private last: Ask | null = null;
  message = '';
  way: Way | null = null;
  runs = 0;

  constructor() {
    super();
    let saved: string | null = null;
    this.auth = createAuthSession({
      provider: createLocalProvider({ pick: () => PEOPLE.개인 }),
      store: { read: async () => saved, write: async (value) => void (saved = value), clear: async () => void (saved = null) },
    });
    this.entitlements = createEntitlements({ catalog: CATALOG, provider: this.plans });
    this.auth.subscribe(() => {
      const state = this.auth.getState();
      void this.entitlements.setSubject(state.status === 'signed_in' ? { user: state.identity.userId, team: state.identity.team?.id ?? null } : null);
      this.changed();
    });
    this.entitlements.subscribe(this.changed);
    this.pipeline = createPipeline<Ask, string>({
      name: 'AI에게 맡기기',
      required: ['로그인', '요금제'],
      stages: [
        { name: '로그인', run: (_, { deny }) => void (this.auth.getState().status !== 'signed_in' && deny({ code: 'login.required', message: '로그인이 필요합니다' })) },
        {
          name: '요금제',
          run: ({ model }, { deny }) => {
            for (const name of ['ai', model]) {
              const decision = this.entitlements.check(name);
              if (!decision.allowed) deny({ code: decision.denial.code, message: '지금 요금제에서는 쓸 수 없습니다', data: decision.denial });
            }
          },
        },
      ],
      handle: () => ((this.runs += 1), `맡겼습니다 (${this.runs}번째)`),
    });
  }
  async ask(ask: Ask): Promise<void> {
    this.last = ask;
    const outcome = await this.pipeline.run(ask);
    this.way = null;
    if (outcome.status === 'done') this.message = outcome.response ?? '';
    else if (outcome.status === 'denied') {
      const { code, message, data } = outcome.denial!;
      this.message = message ?? '';
      const needs = code === 'plan.required' ? (data as Extract<Denial, { code: 'plan.required' }>).needs : null;
      if (code === 'login.required') this.way = { label: '로그인하고 이어서', go: () => this.auth.signIn() };
      else if (needs) this.way = { label: `${PLAN[needs as PlanId]}으로 올리고 이어서`, go: () => this.setPlan(needs as PlanId) };
    }
    this.changed();
  }
  async follow(): Promise<void> {
    await this.way?.go();
    if (this.last) await this.ask(this.last);
  }
  async setPlan(plan: PlanId): Promise<void> {
    this.plans.set({ plan });
    await this.entitlements.refresh();
  }
  dispose() {
    this.entitlements.dispose();
  }
}

export function AccessView({ demo }: { demo: AccessDemo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  const state = demo.auth.getState();
  return (
    <div className="au-demo">
      <div className="au-row">
        <Who state={state} />
        <Badge variant="accent" data-testid="plan">{PLAN[demo.entitlements.getView().plan as PlanId]}</Badge>
        {state.status === 'signed_in' && <Button size="sm" onClick={() => void demo.auth.signOut()}>로그아웃</Button>}
      </div>
      <div className="au-row">
        <Button variant="primary" onClick={() => void demo.ask({ model: 'model.acp' })}>내 AI 계정으로 맡기기</Button>
        <Button onClick={() => void demo.ask({ model: 'model.api' })}>API 키로 맡기기</Button>
      </div>
      <p role="status" data-testid="message">{demo.message || '눌러 보세요'}</p>
      {demo.way && <Button variant="outline" onClick={() => void demo.follow()}>{demo.way.label}</Button>}
    </div>
  );
}
