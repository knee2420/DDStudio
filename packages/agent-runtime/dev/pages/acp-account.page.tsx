import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useSyncExternalStore } from 'react';
import { createAgentRuntime } from '../../src/index';
import { createAcpProvider, inspectAcpAccount, signInAcpAccount, signOutAcpAccount, type AcpAccountOptions, type AcpAccountReport } from '../../src/providers/acp/index';
import { FakeAccountAgent, type AccountStyle } from '../fakeAccountAgent';

const STYLES: Record<AccountStyle, string> = { browser: '브라우저로 로그인하는 에이전트', terminal: '터미널로 로그인하는 에이전트', old: '로그인을 알려 주지 않는 에이전트' };
const STATE = { ready: '이어짐', needs_login: '로그인 필요', unknown: '알 수 없음' };

class AccountDemo {
  private version = 0;
  private readonly listeners = new Set<() => void>();
  private abort: AbortController | null = null;
  agent!: FakeAccountAgent;
  report: AcpAccountReport | null = null;
  /** 열려 있는 터미널 */
  terminal: { args: string; finish: (code: number) => void } | null = null;
  message = '';
  constructor() {
    void this.pick('browser');
  }
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getVersion = () => this.version;
  readonly changed = () => {
    this.version += 1;
    for (const listener of this.listeners) listener();
  };
  private get options(): AcpAccountOptions {
    return {
      connect: this.agent.connect,
      runInTerminal: ({ args }, signal) =>
        new Promise((resolve) => {
          const finish = (code: number | null) => {
            this.agent.isSignedIn ||= code === 0;
            this.terminal = null;
            this.changed();
            resolve(code);
          };
          signal.addEventListener('abort', () => finish(null), { once: true });
          this.terminal = { args: args.join(' '), finish };
          this.changed();
        }),
    };
  }
  private async act(work: () => Promise<AcpAccountReport>, done: string) {
    try {
      this.report = await work();
      this.message = done;
    } catch (error) {
      this.message = (error as Error).name === 'AbortError' ? '그만두었습니다' : '로그인하지 못했습니다';
    }
    this.changed();
  }
  pick(style: AccountStyle) {
    this.cancel();
    this.agent = new FakeAccountAgent(style, this.changed);
    this.report = null;
    return this.act(() => inspectAcpAccount(this.options), '');
  }
  signIn(methodId: string) {
    this.abort = new AbortController();
    const { signal } = this.abort;
    return this.act(() => signInAcpAccount(this.options, methodId, signal), '이어졌습니다');
  }
  cancel() {
    this.abort?.abort();
    if (this.agent) this.agent.asking = null;
  }
  signOut = () => this.act(() => signOutAcpAccount(this.options), '계정을 끊었습니다');
  look = () => this.act(() => inspectAcpAccount(this.options), '다시 확인했습니다');
  async ask() {
    this.message = '';
    for await (const event of createAgentRuntime({ providers: [createAcpProvider({ connect: this.agent.connect })] }).run({ providerId: 'acp', sessionId: 's', prompt: '안녕' }).events) {
      if (event.type === 'text') this.message += event.delta;
      if (event.type === 'error') this.message = event.code === 'auth_failed' ? 'AI 계정에 로그인해야 합니다' : event.message;
    }
    this.changed();
  }
}

function AccountView({ demo }: { demo: AccountDemo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  const { report, agent } = demo;
  return (
    <div style={{ display: 'grid', gap: 'var(--dd-space-4)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--dd-space-2)' }}>
        {Object.entries(STYLES).map(([style, label]) => <Button key={style} size="sm" variant={agent.style === style ? 'primary' : 'outline'} onClick={() => void demo.pick(style as AccountStyle)}>{label}</Button>)}
      </div>
      {report && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--dd-space-2)' }}>
          <Badge data-testid="account-state" variant={report.state === 'ready' ? 'success' : 'warning'}>{STATE[report.state]}</Badge>
          {report.accounts.map((each) => <span key={each.label} data-testid="account">{`${each.label} · ${each.email ?? ''}`}</span>)}
          {report.state !== 'ready' && report.methods.map((method) => <Button key={method.id} variant="primary" onClick={() => void demo.signIn(method.id)}>{method.name}</Button>)}
          {report.state !== 'ready' && report.methods.length === 0 && <span data-testid="guide">이 프로그램에서 직접 로그인한 뒤 「다시 확인」을 눌러 주세요</span>}
          {report.state === 'ready' && report.canSignOut && <Button onClick={() => void demo.signOut()}>계정 끊기</Button>}
          <Button variant="ghost" onClick={() => void demo.look()}>다시 확인</Button>
          <Button onClick={() => void demo.ask()}>일 맡기기</Button>
        </div>
      )}
      {agent.asking && (
        <div role="dialog" aria-label="에이전트가 연 로그인 화면" style={{ display: 'flex', gap: 'var(--dd-space-2)' }}>
          <strong>에이전트가 연 로그인 화면</strong>
          <Button onClick={() => agent.asking?.finish(true)}>허락</Button>
          <Button onClick={() => agent.asking?.finish(false)}>거절</Button>
          <Button variant="ghost" onClick={() => demo.cancel()}>그만두기</Button>
        </div>
      )}
      {demo.terminal && (
        <div role="dialog" aria-label="터미널" style={{ display: 'flex', gap: 'var(--dd-space-2)' }}>
          <code data-testid="terminal">{`> fake-agent ${demo.terminal.args}`}</code>
          <Button onClick={() => demo.terminal?.finish(0)}>터미널에서 마치기</Button>
          <Button variant="ghost" onClick={() => demo.terminal?.finish(1)}>터미널 닫기</Button>
        </div>
      )}
      <p role="status" data-testid="account-message">{demo.message || '눌러 보세요'}</p>
    </div>
  );
}

type T = Tester<AccountDemo>;
const state = (t: T) => t.text('[data-testid=account-state]');
const message = (t: T) => t.text('[data-testid=account-message]');

export default featurePages<AccountDemo, Feature<AccountDemo>>({
  group: 'AI 계정',
  exportPath: 'agent-runtime/providers/acp',
  setup: () => new AccountDemo(),
  render: (demo) => <AccountView demo={demo} />,
  dispose: (demo) => demo.cancel(),
})({
  order: 1,
  title: '내 AI 계정 잇기 (ACP)',
  does: '사람이 가진 AI 계정은 에이전트가 스스로 로그인합니다. 우리는 방법을 보여 주고 부탁만 합니다. 토큰은 우리에게 오지 않습니다.',
  cannot: '에이전트가 방법을 알려 주지 않으면 앱에서 로그인할 수 없습니다. 그때는 그 프로그램에서 직접 하라고 안내합니다. 여기서는 가짜 에이전트를 씁니다.',
  ours: 'inspectAcpAccount · signInAcpAccount · signOutAcpAccount',
  original: 'ACP의 authMethods · authenticate · auth/status · logout',
  checks: [
    {
      title: '브라우저로 로그인한다',
      steps: '로그인 단추를 누르고 에이전트가 연 화면에서 허락한다.',
      async run(t) {
        await t.click('일 맡기기');
        await t.expect('로그인하지 않으면 일을 맡지 않는다', () => message(t), (s) => s === 'AI 계정에 로그인해야 합니다');
        await t.click('브라우저로 로그인');
        await t.click('허락');
        await t.expect('어느 계정인지 보인다', () => t.text('[data-testid=account]'), (s) => s.includes('시험용 구독'));
        await t.click('일 맡기기');
        await t.expect('이제 답한다', () => message(t), (s) => s === '안녕하세요.');
      },
    },
    {
      title: '터미널로 로그인한다',
      steps: '터미널로 로그인하는 에이전트를 고르고 터미널에서 마친다.',
      async run(t) {
        await t.click(STYLES.terminal);
        await t.click('터미널로 로그인');
        await t.expect('에이전트가 준 말을 붙여 띄운다', () => t.text('[data-testid=terminal]'), (s) => s === '> fake-agent login');
        await t.click('터미널에서 마치기');
        await t.expect('이어졌다', () => state(t), (s) => s === '이어짐');
      },
    },
    {
      title: '방법을 모르면 안내만 한다',
      steps: '로그인을 알려 주지 않는 에이전트를 고르고, 밖에서 로그인한 뒤 다시 확인한다.',
      async run(t) {
        await t.click(STYLES.old);
        await t.expect('직접 하라고 안내한다', () => t.text('[data-testid=guide]'), (s) => s.includes('직접 로그인'));
        await t.code('밖에서 로그인', () => void (t.demo.agent.isSignedIn = true));
        await t.click('다시 확인');
        await t.expect('이어졌다', () => state(t), (s) => s === '이어짐');
      },
    },
    {
      title: '거절하거나 그만둘 수 있다',
      steps: '거절하고, 다시 눌러 그만둔다.',
      async run(t) {
        await t.click('브라우저로 로그인');
        await t.click('거절');
        await t.expect('못 했다고 알린다', () => message(t), (s) => s === '로그인하지 못했습니다');
        await t.click('브라우저로 로그인');
        await t.click('그만두기');
        await t.expect('그만두었다', () => message(t), (s) => s === '그만두었습니다');
        await t.expect('아직 로그인이 필요하다', () => state(t), (s) => s === '로그인 필요');
      },
    },
  ],
});
