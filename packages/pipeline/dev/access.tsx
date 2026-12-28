import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useSyncExternalStore } from 'react';
import { createPipeline, HANDLE, tapStream, type Outcome, type Stage } from '../src/index';
import { pause, RESULT, StageLine, type StageState } from './demo';

/** 한 번 물을 때 미리 잡아 두는 양 */
const RESERVE = 10;
const ANSWER = ['계약', '기간은 ', '2027년 ', '2월까지', '입니다.'];

interface Ask {
  model: '기본' | '고급';
}
type Answer = AsyncIterable<string>;
/** 등급과 한도를 정하는 쪽. 실제로는 entitlement 패키지가 맡는다 */
export interface Account {
  isSignedIn: boolean;
  plan: 'free' | 'pro';
  tokens: number;
}
interface View {
  account: Account;
  states: Record<string, StageState>;
  outcome: Outcome<Ask, Answer> | null;
  answer: string;
  isRunning: boolean;
}

/** 막힌 까닭마다 화면이 내미는 것 */
const GUIDES: Readonly<Record<string, { label: string; fix: Partial<Account> }>> = {
  'login.required': { label: '로그인하고 이어서', fix: { isSignedIn: true } },
  'plan.required': { label: 'Pro로 올리고 이어서', fix: { plan: 'pro' } },
  'quota.exceeded': { label: '한도를 채우고 이어서', fix: { tokens: 100 } },
};

/** 모델에게 묻는 길. 로그인, 등급, 한도를 지나야 모델이 불린다 */
export class Access {
  private view: View = { account: { isSignedIn: true, plan: 'free', tokens: 30 }, states: {}, outcome: null, answer: '', isRunning: false };
  private readonly listeners = new Set<() => void>();
  private abort = new AbortController();
  /** 모델이 실제로 불린 횟수 */
  calls = 0;
  /** 판정하는 쪽이 고장 난 것처럼 한다 */
  isJudgeBroken = false;

  readonly pipeline = createPipeline<Ask, Answer>({
    name: '모델에게 묻기',
    required: ['로그인', '등급', '한도'],
    stages: [
      { name: '로그인', run: async (_, { deny }) => { await pause(60); if (!this.account.isSignedIn) deny({ code: 'login.required', message: '로그인이 필요합니다' }); } },
      { name: '등급', run: ({ model }, { deny }) => {
        if (this.isJudgeBroken) throw new Error('등급을 확인할 수 없음');
        if (model === '고급' && this.account.plan === 'free') deny({ code: 'plan.required', message: '고급 모델은 Pro부터 쓸 수 있습니다', data: { needs: 'pro' } });
      } },
      { name: '한도', wrap: async (_, next, { deny }) => {
        if (this.account.tokens < RESERVE) deny({ code: 'quota.exceeded', message: '이번 달 한도를 다 썼습니다', data: { left: this.account.tokens } });
        this.spend(RESERVE);
        let used = 0;
        const giveBack = () => this.spend(used - RESERVE);
        try {
          const answer = await next();
          return answer && tapStream(answer, { onItem: () => (used += 1), onEnd: giveBack });
        } catch (error) {
          giveBack();
          throw error;
        }
      } },
      { name: '모델 연결', run: () => pause(60) },
    ],
    handle: (_, { signal }) => {
      this.calls += 1;
      return (async function* () {
        for (const word of ANSWER) {
          await pause(60, signal);
          yield word;
        }
      })();
    },
    around: [async ({ stage }, next) => {
      if (stage === null) return next();
      this.setState(stage, 'running');
      try {
        const { stopped } = await next();
        this.setState(stage, stopped === null ? 'done' : 'denied');
      } catch {
        this.setState(stage, 'failed');
      }
    }],
  });

  get account() {
    return this.view.account;
  }
  subscribe = (listener: () => void) => (this.listeners.add(listener), () => void this.listeners.delete(listener));
  getView = () => this.view;
  private set(change: Partial<View>) {
    this.view = { ...this.view, ...change };
    this.listeners.forEach((listener) => listener());
  }
  private setState(stage: string, state: StageState) {
    this.set({ states: { ...this.view.states, [stage]: state } });
  }
  private spend(tokens: number) {
    this.setAccount({ tokens: this.account.tokens - tokens });
  }
  setAccount(change: Partial<Account>) {
    this.set({ account: { ...this.account, ...change } });
  }
  insert(stage: Stage<Ask, Answer>) {
    const remove = this.pipeline.use(stage);
    this.set({});
    return () => (remove(), this.set({}));
  }

  async ask(request: Ask, from?: string) {
    if (this.view.isRunning) return;
    this.abort = new AbortController();
    this.set({ states: {}, outcome: null, answer: '', isRunning: true });
    const outcome = await this.pipeline.run(request, { signal: this.abort.signal, from });
    this.set({ outcome });
    try {
      if (outcome.status === 'done') for await (const word of outcome.response ?? []) this.set({ answer: this.view.answer + word });
    } catch {
      this.set({ answer: `${this.view.answer} (끊김)` });
    }
    this.set({ isRunning: false });
  }
  /** 막힌 까닭을 풀고, 막힌 곳부터 이어서 한다 */
  async fixAndResume() {
    const { outcome } = this.view;
    if (outcome?.status !== 'denied') return;
    this.setAccount(GUIDES[outcome.denial.code]?.fix ?? {});
    await this.ask(outcome.context, outcome.stage);
  }
  cancel = () => this.abort.abort(new Error('사람이 그만둠'));
}

export function AccessView({ access }: { access: Access }) {
  const { account, states, outcome, answer, isRunning } = useSyncExternalStore(access.subscribe, access.getView);
  const [variant, label] = outcome ? RESULT[outcome.status] : (['neutral', isRunning ? '검사하는 중' : '아직 묻지 않음'] as const);
  return (
    <div className="db-pane">
      <div className="db-row" data-testid="account">
        <Badge variant="neutral">{account.isSignedIn ? '로그인함' : '로그인 안 함'}</Badge>
        <Badge variant="neutral">{account.plan === 'pro' ? 'Pro' : 'Free'}</Badge>
        <Badge variant="neutral" data-testid="tokens">남은 한도 {account.tokens}</Badge>
      </div>
      <StageLine order={[...access.pipeline.stages(), { name: HANDLE, kind: 'handle' }]} states={states} />
      <div className="db-row">
        <Badge variant={variant} data-testid="outcome">{label}</Badge>
        {outcome?.status === 'denied' && (
          <>
            <span data-testid="why">{outcome.denial.message}</span>
            <code data-testid="code">{outcome.denial.code}</code>
            <Button size="sm" variant="primary" onClick={() => void access.fixAndResume()}>{GUIDES[outcome.denial.code]?.label}</Button>
          </>
        )}
        {outcome?.status === 'failed' && <span data-testid="why">{(outcome.error as Error).message}</span>}
      </div>
      <pre className="db-pre" data-testid="answer" aria-label="모델의 답">{answer || '아직 답이 없습니다'}</pre>
    </div>
  );
}
