import { afterEach, describe, expect, it } from 'vitest';
import { decide, startFakeIssuer, type FakeIssuer } from '../dev/fakeIssuer';
import type { Identity } from '../src/index';
import { listenOnLoopback } from '../src/node';
import { createLocalProvider } from '../src/providers/local/index';
import { createOidcProvider, type OidcOptions } from '../src/providers/oidc/index';
import { providerCases, type ProviderUnderTest } from '../src/testkit/index';

const issuers: FakeIssuer[] = [];
afterEach(() => issuers.splice(0).forEach((each) => each.close()));
const toIdentity: OidcOptions['toIdentity'] = (claims) => ({ userId: String(claims['sub']), name: String(claims['name']), email: null, team: null, role: null });

async function oidc(browser: (url: string) => void | Promise<unknown>, options: Partial<OidcOptions> = {}) {
  const issuer = await startFakeIssuer();
  issuers.push(issuer);
  const provider = createOidcProvider({
    issuer: issuer.issuer, clientId: 'app', allowHttp: true, toIdentity, listen: () => listenOnLoopback({ title: '<앱>', message: '<끝>' }), openBrowser: (url) => void browser(url), ...options,
  });
  return { issuer, provider, signIn: () => provider.signIn(new AbortController().signal) };
}
const ME: Identity = { userId: 'user-1', name: '한가람', email: null, team: null, role: null };

const local = async (): Promise<ProviderUnderTest> => {
  let what = 'approve';
  const { control, ...provider } = createLocalProvider({ pick: (signal) => (what === 'approve' ? ME : new Promise((resolve) => signal.addEventListener('abort', () => resolve(ME)))) });
  return { provider, answer: (next) => void (what = next), setOnline: (isOnline) => void (control.isOnline = isOnline), revokeAll: control.revokeAll };
};
const browser = async (): Promise<ProviderUnderTest> => {
  let what = 'approve';
  const { provider, issuer } = await oidc((url) => void (what === 'approve' && void decide(url, 'approve')));
  return { provider, answer: (next) => void (what = next), setOnline: (isOnline) => void (issuer.control.isOnline = isOnline), revokeAll: issuer.revokeAll };
};
describe.each([['local', local], ['oidc', browser]])('%s가 지키는 것', (_, create) => {
  it.each(providerCases)('$title', async ({ run }) => run(await create()));
});

describe('브라우저 로그인', () => {
  it('주소에 PKCE와 state를 싣고, 비밀은 싣지 않는다', async () => {
    let opened = '';
    let page: Promise<string> | undefined;
    const { signIn } = await oidc((url) => void ((opened = url), (page = decide(url, 'approve'))));
    const { identity, tokens } = await signIn();
    const query = Object.fromEntries(new URL(opened).searchParams);
    expect(query).toMatchObject({ response_type: 'code', code_challenge_method: 'S256', redirect_uri: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/callback$/) });
    expect(Object.keys(query)).not.toContain('client_secret');
    expect(opened).not.toContain(tokens.access);
    expect(identity.name).toBe('한가람');
    expect(await page).toBe('&#60;끝&#62;');
  });
  it('거절하면 denied', async () => {
    const { signIn } = await oidc((url) => decide(url, 'deny'));
    await expect(signIn()).rejects.toMatchObject({ code: 'denied' });
  });
  it('state가 다른 주소는 흘려보내고 진짜를 기다린다', async () => {
    const { signIn } = await oidc(async (url) => {
      const back = new URL(url).searchParams.get('redirect_uri')!;
      expect((await fetch(`${back}?state=other&code=x`)).status).toBe(404);
      expect((await fetch(back.replace('/callback', '/')))!.status).toBe(404);
      await decide(url, 'approve');
    });
    expect((await signIn()).identity.userId).toBe('user-1');
  });
  it('끝나면 돌아오는 자리를 닫는다', async () => {
    let back = '';
    const { signIn } = await oidc((url) => ((back = new URL(url).searchParams.get('redirect_uri')!), decide(url, 'approve')));
    await signIn();
    await expect(fetch(back)).rejects.toThrow(TypeError);
  });
  it('서버가 잠깐 아프면 로그인을 풀지 않는다', async () => {
    const { signIn, provider, issuer } = await oidc((url) => decide(url, 'approve'));
    const current = await signIn();
    issuer.control.isSick = true;
    await expect(provider.refresh(current)).rejects.toMatchObject({ code: 'offline' });
  });
  it('새로 받았는데 다른 사람이면 쓰지 않는다', async () => {
    const { signIn, provider, issuer } = await oidc((url) => decide(url, 'approve'));
    const current = await signIn();
    issuer.control.claims = { sub: 'user-9', name: '남' };
    await expect(provider.refresh(current)).rejects.toMatchObject({ code: 'expired' });
  });
  it('http 서버는 시험이 아니면 받지 않는다', async () => {
    const { signIn } = await oidc(() => undefined, { allowHttp: false });
    await expect(signIn()).rejects.toMatchObject({ code: 'failed' });
  });
});
