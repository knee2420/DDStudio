import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { useSyncExternalStore } from 'react';
import { createEntitlements, type Entitlements } from '../src/index';
import { createSignedProvider } from '../src/providers/signed/index';
import { CATALOG, PLAN_LABEL } from './catalog';

const DAY = 24 * 60 * 60_000;
const BASIS = { base: '바탕 요금제', fresh: '확인됨', grace: '봐주는 중' };

/** 서버가 서명한 증서로 도는 앱 하나. 시계와 인터넷을 마음대로 바꾼다 */
export class OfflineDemo {
  private clock = Date.now();
  private readonly saved: { receipt: string | null } = { receipt: null };
  private readonly keys = generateKeyPair('EdDSA', { extractable: true });
  private entitlements: Entitlements | null = null;
  private version = 0;
  private readonly listeners = new Set<() => void>();
  isOnline = true;
  days = 0;
  readonly ready = this.start();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getVersion = () => this.version;
  private readonly changed = () => {
    this.version += 1;
    for (const listener of this.listeners) listener();
  };
  view = () => this.entitlements?.getView();
  hasAi = () => this.entitlements?.check('ai').allowed ?? false;

  /** 앱을 켠다. 간직한 증서 말고는 아무것도 이어받지 않는다 */
  async start() {
    const { privateKey, publicKey } = await this.keys;
    this.entitlements?.dispose();
    this.entitlements = createEntitlements({
      catalog: CATALOG,
      now: () => this.clock,
      graceMs: 7 * DAY,
      receipts: {
        read: async () => this.saved.receipt,
        write: async (receipt) => void (this.saved.receipt = receipt),
        clear: async () => void (this.saved.receipt = null),
      },
      provider: createSignedProvider({
        publicKey: await exportJWK(publicKey),
        issuer: 'https://plans.test',
        audience: 'ddstudio',
        fetchReceipt: async ({ user, team }) => {
          if (!this.isOnline) throw new Error('인터넷에 닿지 않습니다');
          const at = Math.floor(this.clock / 1000);
          return new SignJWT({ plan: 'pro', team, policies: [] }).setProtectedHeader({ alg: 'EdDSA' }).setSubject(user).setIssuer('https://plans.test').setAudience('ddstudio').setIssuedAt(at).setExpirationTime(at + (3 * DAY) / 1000).sign(privateKey);
        },
      }),
    });
    this.entitlements.subscribe(this.changed);
    await this.entitlements.setSubject({ user: 'user-1', team: null });
  }
  toggleNetwork() {
    this.isOnline = !this.isOnline;
    this.changed();
  }
  pass(days: number) {
    this.days += days;
    this.clock += days * DAY;
    this.changed();
  }
  /** 증서의 요금제를 프리미엄으로 고쳐 쓴다 */
  forge() {
    if (!this.saved.receipt) return;
    const [head, body, signature] = this.saved.receipt.split('.');
    const bytes = Uint8Array.from(atob(body!.replaceAll('-', '+').replaceAll('_', '/')), (each) => each.charCodeAt(0));
    const changed = new TextDecoder().decode(bytes).replace('"pro"', '"premium"');
    this.saved.receipt = [head, btoa(changed).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''), signature].join('.');
    this.changed();
  }
  dispose() {
    this.entitlements?.dispose();
  }
}

export function OfflineView({ demo }: { demo: OfflineDemo }) {
  useSyncExternalStore(demo.subscribe, demo.getVersion);
  const view = demo.view();
  return (
    <div className="en-demo">
      <div className="en-row">
        <Badge variant={demo.isOnline ? 'success' : 'danger'}>{demo.isOnline ? '인터넷 됨' : '인터넷 끊김'}</Badge>
        <span>{`${demo.days}일 지남`}</span>
        <Button size="sm" onClick={() => demo.toggleNetwork()}>{demo.isOnline ? '인터넷 끊기' : '인터넷 잇기'}</Button>
        <Button size="sm" onClick={() => demo.pass(2)}>이틀 보내기</Button>
        <Button size="sm" onClick={() => demo.pass(-4)}>시계를 나흘 뒤로</Button>
        <Button size="sm" variant="primary" onClick={() => void demo.start()}>앱 다시 켜기</Button>
        <Button size="sm" variant="danger" onClick={() => demo.forge()}>증서 고쳐 쓰기</Button>
      </div>
      {view && (
        <p className="en-row">
          <strong data-testid="plan">{PLAN_LABEL[view.plan]}</strong>
          <span data-testid="basis">{BASIS[view.basis]}</span>
          <span data-testid="ai">{demo.hasAi() ? 'AI 열림' : 'AI 잠김'}</span>
        </p>
      )}
      <small>증서의 기한은 사흘이고, 그 뒤 이레를 더 봐줍니다.</small>
    </div>
  );
}
