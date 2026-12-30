import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AuthError } from '../contract/errors';
import type { RedirectListener } from '../contract/redirect';

export interface LoopbackOptions {
  /** 돌아온 브라우저 창의 제목. 앱의 이름을 준다 */
  title: string;
  /** 돌아온 브라우저에 보일 글 */
  message: string;
  path?: string;
}
const escape = (text: string) => text.replace(/[&<>"]/g, (each) => `&#${each.charCodeAt(0)};`);

/** 이 컴퓨터에서만 닿는 자리를 잠깐 열어 돌아오는 주소를 받는다. 번호는 비어 있는 것을 쓴다 */
export async function listenOnLoopback({ title, message, path = '/callback' }: LoopbackOptions): Promise<RedirectListener> {
  let expected: { state: string; arrive: (url: URL) => void } | null = null;
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', redirectUri);
    const isOurs = request.method === 'GET' && request.headers.host === new URL(redirectUri).host && url.pathname === path && expected !== null && url.searchParams.get('state') === expected.state;
    response.writeHead(isOurs ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close' });
    response.end(isOurs ? `<!doctype html><meta charset="utf-8"><title>${escape(title)}</title><p>${escape(message)}</p>` : '');
    if (isOurs) expected!.arrive(url);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`;
  return {
    redirectUri,
    wait: (state, signal) =>
      new Promise((resolve, reject) => {
        const stop = () => reject(new AuthError('cancelled', '로그인을 그만두었습니다'));
        if (signal.aborted) return stop();
        signal.addEventListener('abort', stop, { once: true });
        expected = { state, arrive: (url) => (signal.removeEventListener('abort', stop), resolve(url)) };
      }),
    close: () => void server.close(),
  };
}
