import { request as requestHttp, type IncomingMessage } from 'node:http';
import { request as requestHttps } from 'node:https';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { CrawlError } from '../core/errors';
import type { Requester } from '../core/types';
import { nameToCheck, publicLookup } from './publicAddress';

const ANSWER_MS = 20_000;
export const ACCEPT = 'text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5';
export const LANGUAGES = 'ko,en;q=0.8';

export interface NodeRequesterOptions {
  /** 막지 않을 안쪽 주소. 시험용 서버에 쓴다 */
  allowInside?: (url: URL) => boolean;
  /** signedIn일 때 실을 쿠키. Node에는 로그인할 창이 없다 */
  cookies?: (url: URL) => string | null;
}

/** 화면 없이 도는 곳에서 쓴다. 앱에서는 회사의 프록시와 인증서를 아는 ./electron을 쓴다 */
export function createNodeRequester({ allowInside = () => false, cookies = () => null }: NodeRequesterOptions = {}): Requester {
  return async (address, { signal, signedIn, userAgent, maxBytes }) => {
    const url = new URL(address);
    const trusted = allowInside(url);
    if (!trusted) nameToCheck(url);
    const cookie = signedIn ? cookies(url) : null;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const request = (url.protocol === 'https:' ? requestHttps : requestHttp)(
        url,
        { signal, ...(!trusted && { lookup: publicLookup }), timeout: ANSWER_MS, headers: { accept: ACCEPT, 'accept-encoding': 'gzip, deflate, br', 'accept-language': LANGUAGES, 'user-agent': userAgent, ...(cookie && { cookie }) } },
        resolve,
      );
      request.on('timeout', () => request.destroy(new CrawlError('timeout', '사이트가 답하지 않습니다', { temporary: true })));
      request.on('error', (error) => reject(signal.aborted ? signal.reason : error instanceof CrawlError ? error : new CrawlError('network', `사이트에 닿지 못했습니다: ${error.message}`, { temporary: true, cause: error })));
      request.end();
    });
    const headers = Object.fromEntries(Object.entries(response.headers).map(([name, value]) => [name, String(value)]));
    const status = response.statusCode ?? 0;
    if (status >= 300 && status < 400) {
      response.destroy();
      return { status, headers, bytes: new Uint8Array() };
    }
    try {
      return { status, headers, bytes: await readBody(response, maxBytes) };
    } catch (error) {
      signal.throwIfAborted();
      throw error instanceof CrawlError ? error : new CrawlError('network', '받는 도중에 끊겼습니다', { temporary: true, cause: error });
    }
  };
}

export const tooLarge = (maxBytes: number) => new CrawlError('too_large', `${Math.round(maxBytes / 1024 / 1024)}MB가 넘는 페이지는 읽지 않습니다`);

async function readBody(response: IncomingMessage, maxBytes: number): Promise<Uint8Array> {
  const encoding = response.headers['content-encoding'];
  const unpack = encoding === 'gzip' ? createGunzip() : encoding === 'br' ? createBrotliDecompress() : encoding === 'deflate' ? createInflate() : null;
  if (unpack) response.on('error', (error) => unpack.destroy(error));
  const chunks: Buffer[] = [];
  let size = 0;
  // 풀고 난 크기로 센다. 작게 눌러 보낸 큰 파일도 막힌다
  for await (const chunk of (unpack ? response.pipe(unpack) : response) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) {
      response.destroy();
      throw tooLarge(maxBytes);
    }
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
