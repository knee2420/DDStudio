import { net, protocol } from 'electron';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { extensionOf } from '../../../base/common/path';
import { WORKSPACE_SCHEME } from '../../files/common/files';
import type { IFileHostService } from '../../files/node/fileService';
import { isAppError } from '../../ipc/common/appError';

/** 빌드한 화면을 여는 주소. file:로 열면 글꼴과 WASM을 가져오지 못하고 출처도 뒤섞인다 */
const APP_SCHEME = 'ddapp';
export const appUrl = (page: string): string => `${APP_SCHEME}://app/${page}`;

/** 화면이 가져올 수 있는 것. 문서에 든 글이 스크립트로 돌지 못하게 막는다 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https: ${WORKSPACE_SCHEME}:`,
  `media-src 'self' data: blob: https: ${WORKSPACE_SCHEME}:`,
  "font-src 'self' data:",
  `connect-src 'self' data: blob: ${WORKSPACE_SCHEME}:`,
  "worker-src 'self' blob:",
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const TYPES: Readonly<Record<string, string>> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', pdf: 'application/pdf',
};
const PAGE_TYPES: Readonly<Record<string, string>> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };

/** `app.whenReady()`보다 먼저 불러야 한다 */
export function registerSchemes(): void {
  const privileges = { standard: true, secure: true, supportFetchAPI: true, stream: true };
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { ...privileges, codeCache: true } },
    { scheme: WORKSPACE_SCHEME, privileges },
  ]);
}

export function serveApp(folder: string): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const file = normalize(join(folder, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(folder + sep)) return new Response(null, { status: 403 });
    const found = await net.fetch(pathToFileURL(file).href).catch(() => null);
    if (!found) return new Response(null, { status: 404 });
    const headers = new Headers(found.headers);
    const type = PAGE_TYPES[extname(file)];
    if (type) headers.set('content-type', type);
    headers.set('content-security-policy', POLICY);
    return new Response(found.body, { status: found.status, headers });
  });
}

/** 작업 폴더의 그림과 소리. 폴더 밖은 filesystem 패키지가 막는다 */
export function serveWorkspaceFiles(files: IFileHostService): void {
  protocol.handle(WORKSPACE_SCHEME, async (request) => {
    const uri = decodeURIComponent(new URL(request.url).pathname).replace(/^\//, '');
    const type = TYPES[extensionOf(uri)];
    // 그림과 소리만 준다. HTML을 주면 이 주소로 스크립트가 돌 수 있다
    if (!type) return new Response(null, { status: 415 });
    try {
      const { bytes } = await files.readBytes(uri);
      const headers: Record<string, string> = { 'content-type': type, 'accept-ranges': 'bytes', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'no-cache' };
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '');
      if (!range) return new Response(new Uint8Array(bytes), { headers });
      const from = Number(range[1]);
      const to = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
      if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${bytes.length}` } });
      return new Response(new Uint8Array(bytes.subarray(from, to + 1)), { status: 206, headers: { ...headers, 'content-range': `bytes ${from}-${to}/${bytes.length}` } });
    } catch (error) {
      return new Response(null, { status: isAppError(error, 'not_found') ? 404 : 403 });
    }
  });
}
