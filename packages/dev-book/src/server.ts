import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';

export type ApiHandlers = Record<string, (input: any) => unknown>;

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

/** 스토리북 화면이 Node 쪽 실제 코드를 부르는 개발 서버 API. 앱에는 들어가지 않는다. */
export function devApi(options: { base: string; create: () => { handlers: ApiHandlers; dispose?: () => unknown } }): Plugin {
  return {
    name: `dev-api:${options.base}`,
    configureServer(server) {
      const { handlers, dispose } = options.create();
      server.httpServer?.once('close', () => void dispose?.());
      server.middlewares.use(options.base, (request, response) => {
        const method = (request.url ?? '').replace(/^\//, '').split('?')[0]!;
        const send = (status: number, body: unknown) => {
          response.writeHead(status, { 'content-type': 'application/json' });
          response.end(JSON.stringify(body));
        };
        // JSON 본문만 받아 다른 사이트가 보낸 단순 요청(form 등)을 막는다
        if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) {
          return send(405, { error: 'POST application/json만 받습니다' });
        }
        if (!Object.hasOwn(handlers, method)) return send(404, { error: `모르는 메서드: ${method}` });
        readBody(request)
          .then((input) => handlers[method]!(input))
          .then(
            (result) => send(200, { result: result ?? null }),
            (error: unknown) => send(500, { error: error instanceof Error ? error.message : String(error) }),
          );
      });
    },
  };
}
