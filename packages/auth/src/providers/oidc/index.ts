import * as oauth from 'oauth4webapi';
import { AuthError } from '../../contract/errors';
import type { Identity } from '../../contract/identity';
import type { AuthProvider, SignedIn } from '../../contract/provider';
import type { RedirectListener } from '../../contract/redirect';

export interface OidcOptions {
  /** 로그인 서버의 주소 */
  issuer: string;
  clientId: string;
  scopes?: readonly string[];
  /** 사람의 브라우저로 연다. 앱 안의 창으로 열지 않는다 */
  openBrowser: (url: string) => void | Promise<void>;
  listen: () => Promise<RedirectListener>;
  /** 서버가 알려 준 것에서 누구인지 읽는다 */
  toIdentity: (claims: Readonly<Record<string, unknown>>) => Identity;
  /** 시험용 서버는 http로 돈다 */
  allowHttp?: boolean;
  now?: () => number;
}

/** 라이브러리의 실패를 우리 말로 바꾼다 */
function translate(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  if (error instanceof oauth.AuthorizationResponseError) return error.error === 'access_denied' ? new AuthError('denied', '로그인 화면에서 거절했습니다') : new AuthError('failed', `로그인 서버가 거절했습니다 (${error.error})`);
  if (error instanceof oauth.ResponseBodyError) {
    if (error.error === 'invalid_grant') return new AuthError('expired', '다시 로그인해야 합니다');
    return new AuthError(error.status >= 500 ? 'offline' : 'failed', `로그인 서버가 거절했습니다 (${error.error})`);
  }
  // 닿지 않으면 fetch가 TypeError를 던진다. 서버가 잠깐 아픈 것도 로그인을 풀 까닭은 아니다
  if (error instanceof TypeError && !(error as { code?: unknown }).code) return new AuthError('offline', '로그인 서버에 닿지 않습니다', { cause: error });
  const status = error instanceof oauth.OperationProcessingError && error.cause instanceof Response ? error.cause.status : 0;
  return status >= 500 ? new AuthError('offline', '로그인 서버가 답하지 못합니다') : new AuthError('failed', '로그인하지 못했습니다', { cause: error });
}

/** 브라우저에서 로그인하고 앱으로 돌아온다(OAuth 2.0 Authorization Code + PKCE) */
export function createOidcProvider(options: OidcOptions): AuthProvider {
  const { issuer, clientId, scopes = ['openid', 'profile', 'email', 'offline_access'], openBrowser, listen, toIdentity, allowHttp = false, now = Date.now } = options;
  const client: oauth.Client = { client_id: clientId };
  // 설치된 앱은 비밀을 숨길 수 없다. 그 자리를 PKCE가 맡는다
  const clientAuth = oauth.None();
  const http = { [oauth.allowInsecureRequests]: allowHttp };
  let found: oauth.AuthorizationServer | null = null;
  async function discover(signal?: AbortSignal): Promise<oauth.AuthorizationServer> {
    const url = new URL(issuer);
    return (found ??= await oauth.processDiscoveryResponse(url, await oauth.discoveryRequest(url, { ...http, signal })));
  }
  const toSignedIn = (response: oauth.TokenEndpointResponse, identity: Identity, before: string | null): SignedIn => ({
    identity,
    tokens: {
      access: response.access_token,
      refresh: response.refresh_token ?? before,
      expiresAt: response.expires_in === undefined ? null : now() + response.expires_in * 1000,
    },
  });

  return {
    id: 'oidc',
    async signIn(signal) {
      let listener: RedirectListener | null = null;
      try {
        const server = await discover(signal);
        if (!server.authorization_endpoint) throw new AuthError('failed', '로그인 서버에 로그인 화면이 없습니다');
        listener = await listen();
        const [verifier, state, nonce] = [oauth.generateRandomCodeVerifier(), oauth.generateRandomState(), oauth.generateRandomNonce()];
        const url = new URL(server.authorization_endpoint);
        for (const [name, value] of Object.entries({
          client_id: clientId,
          redirect_uri: listener.redirectUri,
          response_type: 'code',
          scope: scopes.join(' '),
          code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
          code_challenge_method: 'S256',
          state,
          nonce,
        })) url.searchParams.set(name, value);
        const returning = listener.wait(state, signal);
        // 브라우저를 여는 데서 실패하면 기다리던 것은 버린다
        returning.catch(() => undefined);
        await openBrowser(url.href);
        const answer = oauth.validateAuthResponse(server, client, await returning, state);
        const reply = await oauth.authorizationCodeGrantRequest(server, client, clientAuth, answer, listener.redirectUri, verifier, { ...http, signal });
        const result = await oauth.processAuthorizationCodeResponse(server, client, reply, { expectedNonce: nonce, requireIdToken: true });
        return toSignedIn(result, toIdentity(oauth.getValidatedIdTokenClaims(result)!), null);
      } catch (error) {
        throw signal.aborted ? new AuthError('cancelled', '로그인을 그만두었습니다') : translate(error);
      } finally {
        listener?.close();
      }
    },
    async refresh({ identity, tokens }) {
      if (tokens.refresh === null) throw new AuthError('expired', '다시 로그인해야 합니다');
      try {
        const server = await discover();
        const result = await oauth.processRefreshTokenResponse(server, client, await oauth.refreshTokenGrantRequest(server, client, clientAuth, tokens.refresh, http));
        const claims = oauth.getValidatedIdTokenClaims(result);
        const next = claims ? toIdentity(claims) : identity;
        if (next.userId !== identity.userId) throw new AuthError('expired', '다른 사람의 로그인이 왔습니다');
        return toSignedIn(result, next, tokens.refresh);
      } catch (error) {
        throw translate(error);
      }
    },
    async signOut({ tokens }) {
      try {
        const server = await discover();
        if (!server.revocation_endpoint) return;
        await oauth.processRevocationResponse(await oauth.revocationRequest(server, client, clientAuth, tokens.refresh ?? tokens.access, http));
      } catch (error) {
        throw translate(error);
      }
    },
  };
}
