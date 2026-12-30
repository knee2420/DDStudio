import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { CrawlError } from '../core/errors';
import type {
  BrowserCompanion,
  CompanionAction,
  CompanionActionResult,
  CompanionPage,
  CompanionStatus,
  CompanionTab,
  ExtractMode,
  Extracted,
  FrameSnapshot,
  NetworkEntry,
  PageSnapshot,
  PageSource,
} from '../core/types';

export const COMPANION_PROTOCOL_VERSION = 1;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const EXTENSION_ORIGIN = /^(?:chrome-extension|moz-extension|safari-web-extension):\/\/[a-z0-9_-]+$/i;
const DEFAULT_CALL_TIMEOUT_MS = 30_000;

export interface CompanionBridgeOptions {
  /** 0이면 운영체제가 빈 포트를 고른다 (권장) */
  port?: number;
  /** 추가로 허용할 Origin (테스트용). 기본은 브라우저 확장 Origin만 허용해 웹페이지 CSRF를 차단한다 */
  allowedOrigins?: readonly string[];
  /** 탭 HTML을 본문/구조화 데이터로 추출하는 함수 */
  extract: (source: PageSource) => Promise<Extracted> | Extracted;
  /** 탭 HTML을 접근성 ref 스냅샷으로 변환하는 함수 */
  snapshot: (html: string, url: string, options?: { frames?: readonly FrameSnapshot[] }) => PageSnapshot;
  /** 에이전트 전용 탭 그룹 이름 */
  tabGroup?: string;
}

export interface CompanionBridge extends BrowserCompanion {
  readonly port: number;
  readonly url: string;
  readonly wsUrl: string;
  /** 확장 팝업에 입력할 6자리 페어링 코드 */
  pairingCode: () => string;
  /** 새 페어링 코드 발급 */
  rotatePairingCode: () => string;
  /** 연결된 확장 강제 해제 (Kill Switch) */
  disconnect: () => void;
  close: () => Promise<void>;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WireFrame {
  opcode: number;
  payload: Buffer;
}

/** 순수 RFC 6455 프레임 인코딩 (서버 → 클라이언트, unmasked) */
function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65_536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/** 순수 RFC 6455 프레임 디코딩 (버퍼에서 완성된 프레임들을 꺼내고 남은 바이트 반환) */
function decodeWsFrames(buffer: Buffer): { frames: WireFrame[]; rest: Buffer } {
  const frames: WireFrame[] = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const first = buffer[offset]!;
    const second = buffer[offset + 1]!;
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let length = second & 0x7f;
    let cursor = offset + 2;
    if (length === 126) {
      if (cursor + 2 > buffer.length) break;
      length = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (length === 127) {
      if (cursor + 8 > buffer.length) break;
      length = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }
    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + length > buffer.length) break;
    const mask = masked ? buffer.subarray(cursor, cursor + 4) : null;
    cursor += maskLen;
    const payload = Buffer.from(buffer.subarray(cursor, cursor + length));
    if (mask) {
      for (let i = 0; i < payload.length; i += 1) payload[i] = payload[i]! ^ mask[i % 4]!;
    }
    frames.push({ opcode, payload });
    offset = cursor + length;
  }
  return { frames, rest: offset === 0 ? buffer : buffer.subarray(offset) };
}

/**
 * 실제 Chrome/Edge/Whale MV3 확장 프로그램과 통신하는 로컬 보안 브릿지 (`127.0.0.1` 전용).
 * - Origin 검증으로 일반 웹사이트의 로컬호스트 CSRF 차단
 * - 6자리 페어링 코드 → 암호화 세션 토큰 교환 (`POST /pair`)
 * - 인증된 WebSocket(`/ws`)으로 탭 조회·열기·읽기·조작·캡처·네트워크 감시 RPC 중계
 */
export async function createCompanionBridge(options: CompanionBridgeOptions): Promise<CompanionBridge> {
  const { port = 0, allowedOrigins = [], extract, snapshot, tabGroup = 'AI Research' } = options;
  const allowSet = new Set(allowedOrigins.map((origin) => origin.toLowerCase()));
  const tokens = new Set<string>();
  const listeners = new Set<(status: CompanionStatus) => void>();
  const pending = new Map<string, PendingRpc>();
  let code = String(randomInt(100_000, 1_000_000));
  let activeSocket: Duplex | null = null;
  let seq = 0;
  let currentStatus: CompanionStatus = {
    state: 'pairing',
    browser: null,
    profile: null,
    protocolVersion: null,
    tabGroup,
    tabsCount: 0,
  };

  const emitStatus = (next: CompanionStatus) => {
    currentStatus = next;
    for (const listener of listeners) listener(next);
  };

  const isAllowedOrigin = (origin: string | undefined): boolean => {
    if (!origin) return false;
    return EXTENSION_ORIGIN.test(origin) || allowSet.has(origin.toLowerCase());
  };

  const safeEqual = (a: string, b: string): boolean => {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && timingSafeEqual(left, right);
  };

  const failAllPending = (reason: string) => {
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new CrawlError('needs_companion', reason));
      pending.delete(id);
    }
  };

  const sendJson = (socket: Duplex, message: unknown) => {
    if (socket.destroyed) return;
    socket.write(encodeWsFrame(0x1, Buffer.from(JSON.stringify(message), 'utf8')));
  };

  const dropSocket = (reason = '동승 브라우저 연결이 끊어졌습니다') => {
    const socket = activeSocket;
    activeSocket = null;
    if (socket && !socket.destroyed) {
      try {
        socket.write(encodeWsFrame(0x8, Buffer.alloc(0)));
      } catch {
        // 무시
      }
      socket.destroy();
    }
    failAllPending(reason);
    emitStatus({ state: 'pairing', browser: null, profile: null, protocolVersion: null, tabGroup, tabsCount: 0 });
  };

  const handleMessage = (raw: string) => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (parsed['type'] === 'hello') {
      const protocolVersion = Number(parsed['protocolVersion'] ?? COMPANION_PROTOCOL_VERSION);
      emitStatus({
        state: 'connected',
        browser: typeof parsed['browser'] === 'string' ? parsed['browser'] : 'Chrome Extension',
        profile: typeof parsed['profile'] === 'string' ? parsed['profile'] : 'default',
        protocolVersion,
        tabGroup: typeof parsed['tabGroup'] === 'string' ? parsed['tabGroup'] : tabGroup,
        tabsCount: Number(parsed['tabsCount'] ?? 0),
      });
      return;
    }
    if (parsed['type'] === 'status') {
      emitStatus({
        ...currentStatus,
        state: 'connected',
        tabsCount: Number(parsed['tabsCount'] ?? currentStatus.tabsCount),
        tabGroup: typeof parsed['tabGroup'] === 'string' ? parsed['tabGroup'] : currentStatus.tabGroup,
      });
      return;
    }
    if (parsed['type'] === 'pong') return;
    const id = typeof parsed['id'] === 'string' ? parsed['id'] : null;
    if (!id) return;
    const entry = pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(id);
    if (parsed['error']) {
      const err = parsed['error'] as { code?: string; message?: string };
      entry.reject(new CrawlError((err.code as never) ?? 'network', err.message ?? '확장 프로그램 요청이 실패했습니다'));
    } else {
      entry.resolve(parsed['result']);
    }
  };

  const callExtension = <T>(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<T> => {
    if (!activeSocket || activeSocket.destroyed || currentStatus.state !== 'connected') {
      return Promise.reject(new CrawlError('needs_companion', '연결된 동승 브라우저 확장이 없습니다'));
    }
    signal?.throwIfAborted();
    const id = `rpc-${(seq += 1)}`;
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer);
        pending.delete(id);
        reject(signal!.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        pending.delete(id);
        reject(new CrawlError('timeout', `동승 브라우저 응답 시간 초과 (${method})`, { temporary: true }));
      }, DEFAULT_CALL_TIMEOUT_MS);
      signal?.addEventListener('abort', onAbort, { once: true });
      pending.set(id, {
        resolve: (value) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(value as T);
        },
        reject: (reason) => {
          signal?.removeEventListener('abort', onAbort);
          reject(reason);
        },
        timer,
      });
      sendJson(activeSocket!, { id, method, params });
    });
  };

  const readBody = (request: IncomingMessage): Promise<string> =>
    new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;
      request.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > 64 * 1024) reject(new Error('요청이 너무 큽니다'));
        else chunks.push(chunk);
      });
      request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      request.on('error', reject);
    });

  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const origin = request.headers.origin;
    const cors = isAllowedOrigin(origin) ? { 'access-control-allow-origin': origin!, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' } : {};
    const reply = (status: number, body: unknown) => response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...cors }).end(JSON.stringify(body));
    if (request.method === 'OPTIONS') return void response.writeHead(isAllowedOrigin(origin) ? 204 : 403, cors).end();
    if (request.method === 'GET' && request.url === '/health') return void reply(200, { ok: true, protocolVersion: COMPANION_PROTOCOL_VERSION, status: currentStatus });
    if (request.method === 'POST' && request.url === '/pair') {
      if (!isAllowedOrigin(origin)) return void reply(403, { error: '허용되지 않은 Origin입니다. 브라우저 확장에서만 연결할 수 있습니다.' });
      void readBody(request)
        .then((raw) => {
          const parsed = JSON.parse(raw || '{}') as { code?: string };
          if (typeof parsed.code !== 'string' || !safeEqual(parsed.code.trim(), code)) {
            return void reply(401, { error: '페어링 코드가 일치하지 않습니다' });
          }
          const token = randomBytes(24).toString('base64url');
          tokens.add(token);
          code = String(randomInt(100_000, 1_000_000));
          reply(200, { token, protocolVersion: COMPANION_PROTOCOL_VERSION, tabGroup });
        })
        .catch(() => reply(400, { error: '올바른 JSON 요청이 아닙니다' }));
      return;
    }
    reply(404, { error: '찾을 수 없습니다' });
  });

  server.on('upgrade', (request, socket) => {
    const origin = request.headers.origin;
    const parsedUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
    const token = parsedUrl.searchParams.get('token') ?? '';
    const key = request.headers['sec-websocket-key'];
    if (parsedUrl.pathname !== '/ws' || !key) return void socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    if (!isAllowedOrigin(origin)) return void socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    if (!tokens.has(token)) return void socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');

    const accept = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);

    if (activeSocket && activeSocket !== socket) dropSocket('새 확장 연결로 교체되었습니다');
    activeSocket = socket;
    let incoming: Buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      incoming = Buffer.concat([incoming, chunk]);
      const { frames, rest } = decodeWsFrames(incoming);
      incoming = rest;
      for (const frame of frames) {
        if (frame.opcode === 0x8) return dropSocket();
        if (frame.opcode === 0x9) socket.write(encodeWsFrame(0xa, frame.payload));
        else if (frame.opcode === 0x1) handleMessage(frame.payload.toString('utf8'));
      }
    });
    socket.on('close', () => {
      if (activeSocket === socket) dropSocket();
    });
    socket.on('error', () => {
      if (activeSocket === socket) dropSocket();
    });
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const actualPort = (server.address() as AddressInfo).port;

  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`,
    wsUrl: `ws://127.0.0.1:${actualPort}/ws`,
    pairingCode: () => code,
    rotatePairingCode: () => (code = String(randomInt(100_000, 1_000_000))),
    disconnect: () => {
      tokens.clear();
      dropSocket('사용자가 동승 연결을 해제했습니다');
    },
    status: () => currentStatus,
    onStatus(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    listTabs: (signal) => callExtension<CompanionTab[]>('listTabs', {}, signal),
    openTab: (url, opts = {}) => callExtension<CompanionTab>('openTab', { url, background: opts.background ?? true, tabGroup: opts.tabGroup ?? tabGroup }, opts.signal),
    closeTab: async (tabId, signal) => {
      await callExtension('closeTab', { tabId }, signal);
    },
    async readTab(tabId, opts = {}): Promise<CompanionPage> {
      const mode: ExtractMode = opts.mode ?? 'auto';
      const raw = await callExtension<{ url: string; title: string; html: string; frames?: FrameSnapshot[] }>('readTab', { tabId, includeFrames: opts.includeFrames ?? true }, opts.signal);
      const frames = raw.frames ?? [];
      const extracted = await extract({ url: raw.url, mime: 'text/html', charset: 'utf-8', bytes: new TextEncoder().encode(raw.html), frames, mode });
      const snap = extracted.page.snapshot ?? snapshot(raw.html, raw.url, { frames });
      return { tabId, url: raw.url, title: raw.title || extracted.page.title, html: raw.html, frames, extracted, snapshot: snap };
    },
    act: (tabId, action: CompanionAction, signal) => callExtension<CompanionActionResult>('act', { tabId, action }, signal),
    async capture(tabId, signal) {
      const raw = await callExtension<{ base64: string }>('capture', { tabId }, signal);
      return { mime: 'image/png', bytes: new Uint8Array(Buffer.from(raw.base64, 'base64')) };
    },
    readNetwork: (tabId, opts = {}) => callExtension<NetworkEntry[]>('readNetwork', { tabId, limit: opts.limit ?? 50 }, opts.signal),
    async close() {
      dropSocket('브릿지 서버를 종료합니다');
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}

/** Chrome / Edge / Brave / Whale용 Native Messaging Host 매니페스트 JSON 생성기 */
export function buildNativeMessagingManifest(options: {
  hostName: string;
  description: string;
  executablePath: string;
  allowedExtensionIds: readonly string[];
}) {
  return {
    name: options.hostName,
    description: options.description,
    path: options.executablePath,
    type: 'stdio' as const,
    allowed_origins: options.allowedExtensionIds.map((id) => `chrome-extension://${id}/`),
  };
}
