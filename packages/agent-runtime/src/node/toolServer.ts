import type { McpServer } from '@agentclientprotocol/sdk';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import type { OnExchange } from '../contract/trace';
import type { BoundTool } from '../contract/types';

/** 규약이 정한 이름만 쓴다. 받는 쪽마다 점을 다르게 바꾸므로 우리가 먼저 바꾼다 */
export const toMcpToolName = (name: string): string => name.replace(/[^A-Za-z0-9_-]/g, '_');

const Call = z.object({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]).optional(), method: z.string(), params: z.record(z.string(), z.unknown()).optional() });
const PROTOCOL = '2025-06-18';
const MAX_BODY = 4 * 1024 * 1024;

export interface ServedTools {
  servers: McpServer[];
  close(): Promise<void>;
}

/**
 * 우리 도구를 MCP(Streamable HTTP)로 내놓는다. 이 컴퓨터 안에서만, 암호를 아는 쪽만 부를 수 있다.
 * 일 하나가 도는 동안만 열어 둔다
 */
export async function serveTools(name: string, tools: readonly BoundTool[], onExchange?: OnExchange): Promise<ServedTools> {
  const byName = new Map(tools.map((tool) => [toMcpToolName(tool.name), tool]));
  const expected = Buffer.from(`Bearer ${randomBytes(32).toString('base64url')}`);
  const isAllowed = ({ headers: { authorization = '', origin } }: IncomingMessage) => {
    const given = Buffer.from(authorization);
    // 웹 페이지가 이 주소를 부르는 것도 막는다
    return origin === undefined && given.length === expected.length && timingSafeEqual(given, expected);
  };

  const answer = async (method: string, params: Record<string, unknown>): Promise<unknown> => {
    if (method === 'initialize') return { protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name, version: '1.0.0' } };
    if (method === 'ping') return {};
    if (method === 'tools/list') return { tools: [...byName].map(([id, tool]) => ({ name: id, description: tool.description, inputSchema: tool.inputSchema ?? z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }), annotations: { readOnlyHint: tool.effect === 'read' } })) };
    if (method !== 'tools/call') return undefined;
    const tool = byName.get(String(params['name']));
    if (!tool) return { isError: true, content: [{ type: 'text', text: `없는 도구: ${String(params['name'])}` }] };
    const result = await tool.call(params['arguments'] ?? {});
    const images = (result.ok && result.images) || [];
    return { isError: !result.ok, content: [{ type: 'text', text: result.ok ? JSON.stringify(result.output ?? null) : result.error }, ...images.map((image) => ({ type: 'image', ...image }))] };
  };

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const reply = (status: number, body?: unknown) => response.writeHead(status, { 'content-type': 'application/json' }).end(body === undefined ? undefined : JSON.stringify(body));
    if (!isAllowed(request)) return void reply(401);
    // 서버가 먼저 보낼 것은 없다
    if (request.method !== 'POST') return void reply(405);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request as AsyncIterable<Buffer>) {
      if ((size += chunk.length) > MAX_BODY) return void reply(413);
      chunks.push(chunk);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return void reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON이 아닙니다' } });
    }
    const parsed = Call.safeParse(raw);
    if (!parsed.success) return void reply(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: '규약에 맞지 않는 부탁입니다' } });
    const { id, method, params = {} } = parsed.data;
    const name = method === 'tools/call' ? `${method} ${String(params['name'])}` : method;
    onExchange?.({ direction: 'received', channel: 'mcp', name, body: raw });
    if (id === undefined) return void reply(202);
    const result = await answer(method, params);
    const body = { jsonrpc: '2.0', id, ...(result === undefined ? { error: { code: -32601, message: `모르는 부탁: ${method}` } } : { result }) };
    onExchange?.({ direction: 'sent', channel: 'mcp', name, body });
    reply(200, body);
  };

  const server = createServer((request, response) => void handle(request, response).catch(() => response.destroy()));
  // 사람의 답을 기다리는 도구도 있어 시간으로 끊지 않는다
  server.requestTimeout = 0;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    servers: [{ type: 'http', name, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, headers: [{ name: 'Authorization', value: expected.toString() }] }],
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
