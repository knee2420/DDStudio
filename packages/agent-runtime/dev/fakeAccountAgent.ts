import { agent, methods, PROTOCOL_VERSION, RequestError, type AgentApp } from '@agentclientprotocol/sdk';

export type AccountStyle = 'browser' | 'terminal' | 'old';

/** 로그인이 있는 가짜 에이전트. 로그인은 프로그램이 다시 켜져도 남는다 */
export class FakeAccountAgent {
  isSignedIn = false;
  /** 에이전트가 연 로그인 화면. 사람이 누를 때까지 기다린다 */
  asking: { finish: (ok: boolean) => void } | null = null;
  /** 우리가 보낸 부탁의 이름 */
  readonly heard: string[] = [];
  constructor(readonly style: AccountStyle, private readonly onChange: () => void = () => undefined) {}

  readonly connect = (): AgentApp => {
    const note = (name: string) => void this.heard.push(name);
    const app = agent()
      .onRequest(methods.agent.initialize, ({ params }) => ({
        protocolVersion: PROTOCOL_VERSION,
        agentInfo: { name: 'fake-agent', version: '1.0.0' },
        agentCapabilities: this.style === 'old' ? {} : { auth: { status: {}, logout: {} } },
        authMethods:
          this.style === 'browser' ? [{ id: 'browser', name: '브라우저로 로그인', description: '구독 계정으로 들어갑니다' }]
          : this.style === 'terminal' && params.clientCapabilities?.auth?.terminal ? [{ type: 'terminal' as const, id: 'terminal', name: '터미널로 로그인', args: ['login'], env: { FAKE_LOGIN: '1' } }]
          : [],
      }))
      .onRequest(methods.agent.session.new, () => {
        note('session/new');
        if (!this.isSignedIn) throw RequestError.authRequired();
        return { sessionId: 's' };
      })
      .onRequest(methods.agent.session.prompt, async ({ client, params }) => {
        await client.notify(methods.client.session.update, { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '안녕하세요.' } } });
        return { stopReason: 'end_turn' };
      });
    if (this.style === 'old') return app;
    return app
      .onRequest(methods.agent.auth.status, () => (this.isSignedIn ? { state: 'authenticated', accounts: [{ label: '시험용 구독', active: true, email: 'garam@example.test' }] } : { state: 'unauthenticated' }))
      .onRequest(methods.agent.authenticate, async () => {
        note('authenticate');
        const isOk = await new Promise<boolean>((finish) => {
          this.asking = { finish };
          this.onChange();
        });
        this.asking = null;
        if (!isOk) throw new Error('로그인을 거절했습니다');
        this.isSignedIn = true;
        return {};
      })
      .onRequest(methods.agent.logout, () => {
        note('logout');
        this.isSignedIn = false;
        return {};
      });
  };
}
