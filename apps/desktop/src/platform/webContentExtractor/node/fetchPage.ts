import { request as requestHttp, type IncomingMessage } from 'node:http';
import { request as requestHttps } from 'node:https';
import type { LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { AppError } from '../../ipc/common/appError';
import { publicLookup, requireWebUrl } from './publicAddress';

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_MOVES = 5;

export interface FetchedPage {
  url: string;
  type: string;
  charset: string | null;
  bytes: Uint8Array;
}
export interface FetchGuard {
  check(url: string): URL;
  lookup: LookupFunction;
}
const PUBLIC: FetchGuard = { check: requireWebUrl, lookup: publicLookup };

/** 페이지 하나를 받는다. 옮겨 갈 때마다 주소를 다시 확인하고, 쿠키는 싣지 않는다 */
export async function fetchPage(start: string, signal: AbortSignal, guard: FetchGuard = PUBLIC): Promise<FetchedPage> {
  let url = guard.check(start);
  for (let moves = 0; moves <= MAX_MOVES; moves += 1) {
    const response = await send(url, signal, guard);
    const status = response.statusCode ?? 0;
    const next = response.headers.location;
    if (status >= 300 && status < 400 && next) {
      response.destroy();
      url = guard.check(new URL(next, url).href);
      continue;
    }
    if (status !== 200) {
      response.destroy();
      if (status === 401 || status === 407) throw new AppError('needs_login', '로그인이 필요한 페이지입니다');
      if (status === 403 || status === 429) throw new AppError('denied', `페이지가 읽기를 막았습니다 (${status})`);
      if (status === 404 || status === 410) throw new AppError('not_found', '없는 페이지입니다');
      throw new AppError('io_error', `페이지를 받지 못했습니다 (${status})`, { retryable: status >= 500 });
    }
    const [type = '', ...rest] = (response.headers['content-type'] ?? 'text/html').split(';').map((part) => part.trim());
    const charset = rest.find((part) => /^charset=/i.test(part))?.slice(8).replaceAll('"', '') ?? null;
    return { url: url.href, type: type.toLowerCase(), charset, bytes: await readBody(response) };
  }
  throw new AppError('io_error', '페이지가 계속 다른 곳으로 보냅니다');
}

function send(url: URL, signal: AbortSignal, { lookup }: FetchGuard): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? requestHttps : requestHttp)(
      url,
      { signal, lookup, timeout: 20_000, headers: { accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5', 'accept-encoding': 'gzip, deflate, br', 'accept-language': 'ko,en;q=0.8', 'user-agent': 'Mozilla/5.0 (compatible; DocumentReader/1.0)' } },
      resolve,
    );
    request.on('timeout', () => request.destroy(new AppError('timeout', '페이지가 답하지 않습니다', { retryable: true })));
    request.on('error', (error) => reject(error instanceof AppError || error.name === 'AbortError' ? error : new AppError('io_error', `페이지에 닿지 못했습니다: ${error.message}`, { retryable: true, cause: error })));
    request.end();
  });
}

async function readBody(response: IncomingMessage): Promise<Uint8Array> {
  const encoding = response.headers['content-encoding'];
  const unpack = encoding === 'gzip' ? createGunzip() : encoding === 'br' ? createBrotliDecompress() : encoding === 'deflate' ? createInflate() : null;
  if (unpack) response.on('error', (error) => unpack.destroy(error));
  const chunks: Buffer[] = [];
  let size = 0;
  // 풀고 난 크기로 센다. 작게 눌러 보낸 큰 파일도 막힌다
  for await (const chunk of (unpack ? response.pipe(unpack) : response) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) {
      response.destroy();
      throw new AppError('too_large', '30MB가 넘는 페이지는 읽지 않습니다');
    }
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
