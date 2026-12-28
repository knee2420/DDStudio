import { callApi } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useSyncExternalStore } from 'react';
import type { LoginSnapshot } from './loginSandboxApi';
import { sayError, Who } from './sessionDemo';
import { AuthError, type AuthErrorCode } from '../src/index';
import { Changing } from './store';

/** 진짜 브라우저 로그인. 로그인 서버와 돌아오는 자리는 개발 서버(Node)에서 돈다 */
export class BrowserDemo extends Changing {
  private readonly id = crypto.randomUUID();
  private readonly timer = setInterval(() => void (this.now?.state.status === 'signing_in' && this.call('look')), 400);
  now: LoginSnapshot | null = null;
  constructor() {
    super();
    void this.call('look');
  }
  async call(method: string, input: object = {}) {
    this.now = await callApi<LoginSnapshot>('/api/login', method, { id: this.id, ...input });
    this.changed();
  }
  dispose() {
    clearInterval(this.timer);
    void callApi('/api/login', 'close', { id: this.id });
  }
}

const SHOWN = { client_id: '어느 앱', redirect_uri: '돌아올 자리', state: '짝을 맞추는 표', code_challenge: '이 앱만 아는 비밀의 자국' };

export function BrowserView({ demo }: { demo: BrowserDemo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  const { now } = demo;
  if (!now) return <p>켜는 중</p>;
  const isWaiting = now.state.status === 'signing_in' && now.url !== null;
  return (
    <div className="au-demo au-two">
      <section aria-label="앱">
        <h3>앱</h3>
        <Who state={now.state} />
        <div className="au-row">
          {now.state.status === 'signed_out' && <Button variant="primary" onClick={() => void demo.call('signIn')}>로그인</Button>}
          {now.state.status === 'signing_in' && <Button onClick={() => void demo.call('cancel')}>그만두기</Button>}
          {now.state.status === 'signed_in' && <Button onClick={() => void demo.call('signOut')}>로그아웃</Button>}
        </div>
        <p role="status" data-testid="message">{now.error ? sayError(new AuthError(now.error as AuthErrorCode, '')) : `서버에 살아 있는 로그인 ${now.alive}개`}</p>
      </section>
      <section aria-label="브라우저">
        <h3>브라우저</h3>
        {isWaiting ? (
          <>
            <dl className="au-query">
              {Object.entries(SHOWN).map(([name, label]) => (
                <div key={name}>
                  <dt>{label}</dt>
                  <dd><code>{new URL(now.url!).searchParams.get(name)}</code></dd>
                </div>
              ))}
            </dl>
            <div className="au-row">
              <Button variant="primary" onClick={() => void demo.call('decide', { decision: 'approve' })}>허락</Button>
              <Button onClick={() => void demo.call('decide', { decision: 'deny' })}>거절</Button>
              <Button variant="danger" onClick={() => void demo.call('forge')}>가짜 주소로 찌르기</Button>
              <a href={now.url!} target="_blank" rel="noreferrer">진짜 브라우저 창으로 해 보기</a>
            </div>
          </>
        ) : <p>아직 열리지 않았습니다</p>}
        <p data-testid="page">{now.page}</p>
      </section>
    </div>
  );
}
