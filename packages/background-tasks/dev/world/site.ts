import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

/** 한 쪽이 어떻게 답하는지 */
export type PageMood =
  | 'ok'
  /** 처음 한 번은 503 */
  | 'flaky'
  /** 처음 한 번은 429와 Retry-After */
  | 'busy'
  /** 로그인하기 전까지 401 */
  | 'login'
  | 'gone'
  /** 답이 오지 않는다 */
  | 'hang'
  /** 본문의 앞부분만 준다 */
  | 'half';

export interface FakeSite {
  url: (path: string) => string;
  set: (path: string, mood: PageMood) => void;
  login: () => void;
  hits: (path: string) => number;
  /** 사이트마다 한꺼번에 받은 요청이 가장 많았던 수 */
  peak: (site: string) => number;
  /** 요청이 들어온 때 */
  times: (site: string) => number[];
  close: () => Promise<void>;
}

const RETRY_AFTER_S = 1;

/** 이 컴퓨터 안에서만 도는 웹 서버. 주소의 첫 마디를 사이트로 친다 (/news/1) */
export async function openFakeSite(answerMs = 60): Promise<FakeSite> {
  const moods = new Map<string, PageMood>();
  const hits = new Map<string, number>();
  const open = new Map<string, number>();
  const peaks = new Map<string, number>();
  const times = new Map<string, number[]>();
  let loggedIn = false;

  const server = createServer((request, response) => {
    void (async () => {
      const path = (request.url ?? '/').split('?')[0]!;
      const site = path.split('/')[1]!;
      const hit = (hits.get(path) ?? 0) + 1;
      hits.set(path, hit);
      times.set(site, [...(times.get(site) ?? []), Date.now()]);
      open.set(site, (open.get(site) ?? 0) + 1);
      peaks.set(site, Math.max(peaks.get(site) ?? 0, open.get(site)!));
      response.once('close', () => open.set(site, open.get(site)! - 1));

      const send = (status: number, body = '', headers = {}) => response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...headers }).end(body);
      const mood = moods.get(path) ?? 'ok';
      if (mood === 'hang') return;
      await sleep(answerMs);
      if (mood === 'flaky' && hit === 1) return send(503);
      if (mood === 'busy' && hit === 1) return send(429, '', { 'retry-after': String(RETRY_AFTER_S) });
      if (mood === 'login' && !loggedIn) return send(401);
      if (mood === 'gone') return send(404);
      send(200, `${path}의 본문입니다. `.repeat(200), mood === 'half' ? { 'x-truncated': '1' } : {});
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: (path) => `http://127.0.0.1:${port}${path}`,
    set: (path, mood) => void moods.set(path, mood),
    login: () => void (loggedIn = true),
    hits: (path) => hits.get(path) ?? 0,
    peak: (site) => peaks.get(site) ?? 0,
    times: (site) => times.get(site) ?? [],
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** 주소 30개. 여섯 사이트에 흩어져 있고, 일곱은 탈이 난다. 같은 쪽을 가리키는 주소 둘이 더 섞여 있다 */
export function thirtyUrls(site: FakeSite): string[] {
  const paths = ['news', 'blog', 'docs', 'wiki', 'shop', 'lab'].flatMap((name) => Array.from({ length: 5 }, (_, i) => `/${name}/${i + 1}`));
  site.set('/news/2', 'flaky');
  site.set('/blog/3', 'busy');
  site.set('/docs/1', 'login');
  site.set('/docs/4', 'login');
  site.set('/wiki/5', 'gone');
  site.set('/shop/2', 'hang');
  site.set('/lab/3', 'half');
  return [...paths.map(site.url), `${site.url('/news/1')}#top`, `${site.url('/blog/1')}?utm_source=mail`];
}
