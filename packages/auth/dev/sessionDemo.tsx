import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useSyncExternalStore } from 'react';
import { AuthError, createAuthSession, type AuthSession, type AuthState } from '../src/index';
import { createLocalProvider } from '../src/providers/local/index';
import { PEOPLE, type PersonName } from './people';
import { Changing } from './store';

const MINUTE = 60_000;
const SAY: Record<string, string> = { cancelled: '그만두었습니다', denied: '거절했습니다', expired: '다시 로그인해야 합니다', offline: '서버에 닿지 않습니다', failed: '실패했습니다' };
export const sayError = (error: unknown) => SAY[error instanceof AuthError ? error.code : ''] ?? String(error);

/** 가짜 로그인으로 도는 앱 하나. 시계와 인터넷을 마음대로 바꾼다 */
export class SessionDemo extends Changing {
  private clock = Date.now();
  private saved: string | null = null;
  who: PersonName = '개인';
  minutes = 0;
  message = '';
  session: AuthSession;
  readonly local = createLocalProvider({ pick: () => PEOPLE[this.who], lifeMs: 60 * MINUTE, now: () => this.clock });

  constructor() {
    super();
    this.session = this.open();
  }
  private open() {
    const session = createAuthSession({
      provider: this.local,
      now: () => this.clock,
      store: { read: async () => this.saved, write: async (value) => void (this.saved = value), clear: async () => void (this.saved = null) },
    });
    session.subscribe(this.changed);
    return session;
  }
  private async act(work: () => Promise<string>) {
    this.message = await work().catch(sayError);
    this.changed();
  }
  signIn = (who: PersonName) => ((this.who = who), this.act(async () => (await this.session.signIn(), '들어왔습니다')));
  signOut = () => this.act(async () => (await this.session.signOut(), '나갔습니다'));
  /** 간직한 것 말고는 아무것도 이어받지 않는다 */
  restart = () => this.act(async () => ((this.session = this.open()), await this.session.restore(), '앱을 다시 켰습니다'));
  /** 다섯 곳에서 한꺼번에 서버를 부른다 */
  callServer = () =>
    this.act(async () => {
      const tokens = await Promise.all(Array.from({ length: 5 }, () => this.session.getAccessToken()));
      return `다섯 번 모두 ${[...new Set(tokens)].join(', ')}`;
    });
  pass(minutes: number) {
    this.minutes += minutes;
    this.clock += minutes * MINUTE;
    this.changed();
  }
  toggleNetwork() {
    this.local.control.isOnline = !this.local.control.isOnline;
    this.changed();
  }
  revoke() {
    this.local.control.revokeAll();
    this.message = '서버에서 로그인을 끊었습니다';
    this.changed();
  }
}

export function Who({ state }: { state: AuthState }) {
  if (state.status !== 'signed_in') return <p className="au-who" data-testid="who">{state.status === 'signing_in' ? '로그인하는 중' : state.reason === 'expired' ? '로그인이 풀렸습니다' : '로그인하지 않음'}</p>;
  const { name, email, team, role } = state.identity;
  return (
    <p className="au-who" data-testid="who">
      <strong>{name}</strong>
      <span>{` · ${team ? `${team.name} ${role}` : '개인'}`}</span>
      <small>{` ${email ?? ''}`}</small>
    </p>
  );
}

export function SessionView({ demo }: { demo: SessionDemo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  const state = demo.session.getState();
  const { isOnline, issued } = demo.local.control;
  return (
    <div className="au-demo">
      <Who state={state} />
      <div className="au-row">
        {state.status === 'signed_out' && Object.keys(PEOPLE).map((who) => <Button key={who} variant="primary" onClick={() => void demo.signIn(who as PersonName)}>{`${who === '팀 관리자' ? `${who}로` : `${who}으로`} 로그인`}</Button>)}
        {state.status === 'signed_in' && <Button onClick={() => void demo.signOut()}>로그아웃</Button>}
        <Button variant="outline" onClick={() => void demo.restart()}>앱 다시 켜기</Button>
      </div>
      <div className="au-row">
        <Badge variant={isOnline ? 'success' : 'danger'}>{isOnline ? '인터넷 됨' : '인터넷 끊김'}</Badge>
        <span>{`${demo.minutes}분 지남`}</span>
        <span data-testid="issued">{`토큰 ${issued()}번 받음`}</span>
        <Button size="sm" onClick={() => void demo.callServer()}>서버 다섯 번 부르기</Button>
        <Button size="sm" onClick={() => demo.pass(61)}>61분 보내기</Button>
        <Button size="sm" onClick={() => demo.toggleNetwork()}>{isOnline ? '인터넷 끊기' : '인터넷 잇기'}</Button>
        <Button size="sm" variant="danger" onClick={() => demo.revoke()}>서버에서 끊기</Button>
      </div>
      <p role="status" data-testid="message">{demo.message || '눌러 보세요'}</p>
    </div>
  );
}
