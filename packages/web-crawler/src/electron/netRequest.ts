import type { net, Session } from 'electron';
import { CrawlError } from '../core/errors';
import type { RawResponse, Requester } from '../core/types';
import { ACCEPT, LANGUAGES, tooLarge } from '../net/nodeRequester';

const ANSWER_MS = 20_000;

/** 그 저장소의 쿠키와 프록시로 받는다. 다른 곳으로 보내면 따라가지 않고 그대로 알린다. 안쪽 주소는 부르는 쪽이 막는다 */
export function requestWith(request: typeof net.request, web: Session, address: string, { signal, signedIn, userAgent, maxBytes }: Omit<Parameters<Requester>[1], 'userAgent'> & { userAgent?: string }): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const call = request({ url: address, session: web, redirect: 'manual', credentials: signedIn ? 'include' : 'omit', useSessionCookies: signedIn });
    call.setHeader('Accept', ACCEPT);
    call.setHeader('Accept-Language', LANGUAGES);
    if (userAgent !== undefined) call.setHeader('User-Agent', userAgent);
    let ended = false;
    const end = (then: () => void) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      then();
      call.abort();
    };
    const fail = (error: unknown) => end(() => reject(error));
    const onAbort = () => fail(signal.reason);
    const timer = setTimeout(() => fail(new CrawlError('timeout', '사이트가 답하지 않습니다', { temporary: true })), ANSWER_MS);
    signal.addEventListener('abort', onAbort, { once: true });
    const broken = (error: Error) => fail(new CrawlError('network', `사이트에 닿지 못했습니다: ${error.message}`, { temporary: true, cause: error }));
    call.on('error', broken);
    call.on('redirect', (status, _method, location) => end(() => resolve({ status, headers: { location }, bytes: new Uint8Array() })));
    call.on('login', (_info, answer) => answer());
    call.on('response', (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const headers = Object.fromEntries(Object.entries(response.headers).map(([name, value]) => [name.toLowerCase(), String(value)]));
      response.on('error', broken);
      response.on('aborted', () => broken(new Error('받는 도중에 끊겼습니다')));
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) fail(tooLarge(maxBytes));
        else chunks.push(chunk);
      });
      response.on('end', () => end(() => resolve({ status: response.statusCode, headers, bytes: new Uint8Array(Buffer.concat(chunks)) })));
    });
    call.end();
  });
}
