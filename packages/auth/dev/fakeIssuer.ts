import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** 이 컴퓨터에서만 도는 가짜 로그인 서버(OpenID Connect). 비밀번호는 묻지 않는다 */
export async function startFakeIssuer({ lifeSeconds = 3600 }: { lifeSeconds?: number } = {}) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const codes = new Map<string, URLSearchParams>();
  const refreshes = new Set<string>();
  const control = { isOnline: true, tokenRequests: 0, /** 서버가 아픈 것처럼 한다 */ isSick: false, claims: { sub: 'user-1', name: '한가람', email: 'garam@example.test' } as Record<string, unknown> };
  let issuer = '';

  const idToken = (clientId: string, nonce: string | null) => {
    const at = Math.floor(Date.now() / 1000);
    const body = `${encode({ alg: 'RS256' })}.${encode({ ...control.claims, iss: issuer, aud: clientId, iat: at, exp: at + 300, ...(nonce && { nonce }) })}`;
    return `${body}.${sign('sha256', Buffer.from(body), privateKey).toString('base64url')}`;
  };
  const tokensFor = (clientId: string, nonce: string | null) => {
    const refresh = randomUUID();
    refreshes.add(refresh);
    return { access_token: randomUUID(), token_type: 'bearer', expires_in: lifeSeconds, refresh_token: refresh, id_token: idToken(clientId, nonce) };
  };
  function exchange(form: URLSearchParams): object | null {
    if (form.get('grant_type') === 'refresh_token') return refreshes.delete(form.get('refresh_token') ?? '') ? tokensFor(form.get('client_id')!, null) : null;
    const asked = codes.get(form.get('code') ?? '');
    codes.delete(form.get('code') ?? '');
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
    if (!asked || asked.get('code_challenge') !== challenge || asked.get('redirect_uri') !== form.get('redirect_uri')) return null;
    return tokensFor(form.get('client_id')!, asked.get('nonce'));
  }

  const server = createServer((request, response) => {
    void (async () => {
      if (!control.isOnline) return void request.socket.destroy();
      const url = new URL(request.url ?? '/', issuer);
      const json = (status: number, body: object) => response.writeHead(status, { 'content-type': 'application/json', connection: 'close' }).end(JSON.stringify(body));
      if (control.isSick) return json(503, { error: 'temporarily_unavailable' });
      if (url.pathname === '/.well-known/openid-configuration')
        return json(200, { issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, revocation_endpoint: `${issuer}/revoke`, code_challenge_methods_supported: ['S256'] });
      if (url.pathname === '/authorize') {
        const decision = url.searchParams.get('decision');
        if (!decision) {
          const link = (value: string, label: string) => `<a href="${`${url.pathname}${url.search}&decision=${value}`.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">${label}</a>`;
          return response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><meta charset="utf-8"><title>가짜 로그인 서버</title><h1>DDStudio에 로그인할까요?</h1><p>시험용입니다. 비밀번호를 묻지 않습니다.</p><p>${link('approve', '허락')} · ${link('deny', '거절')}</p>`);
        }
        const back = new URL(url.searchParams.get('redirect_uri')!);
        back.searchParams.set('state', url.searchParams.get('state')!);
        if (decision === 'approve') {
          const code = randomUUID();
          codes.set(code, url.searchParams);
          back.searchParams.set('code', code);
        } else back.searchParams.set('error', 'access_denied');
        return response.writeHead(302, { location: back.href, connection: 'close' }).end();
      }
      const form = new URLSearchParams(await text(request));
      if (url.pathname === '/token') {
        control.tokenRequests += 1;
        const issued = exchange(form);
        return issued ? json(200, issued) : json(400, { error: 'invalid_grant' });
      }
      if (url.pathname === '/revoke') {
        refreshes.delete(form.get('token') ?? '');
        return response.writeHead(200, { connection: 'close' }).end();
      }
      response.writeHead(404).end();
    })();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    issuer,
    control,
    revokeAll: () => refreshes.clear(),
    /** 로그인이 몇 개 살아 있는가 */
    alive: () => refreshes.size,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
export type FakeIssuer = Awaited<ReturnType<typeof startFakeIssuer>>;

/** 로그인 화면에서 사람이 누른 것처럼 하고, 마지막에 뜬 글을 돌려준다 */
export async function decide(url: string, decision: 'approve' | 'deny'): Promise<string> {
  const reply = await fetch(`${url}&decision=${decision}`);
  return (await reply.text()).replace(/<title>.*<\/title>|<[^>]+>/g, '').trim();
}
