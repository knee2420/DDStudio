import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ModelRequest {
  model: string;
  messages: { role: string; content: string | null }[];
  tools?: { function: { name: string } }[];
}
export type Reply = { text: string[]; delayMs?: number } | { call: { name: string; input: (request: ModelRequest) => unknown } } | { status: number };

/** OpenAI 방식으로 답하는 가짜 서버. 정해 둔 답을 차례로 준다 */
export async function startModelServer(key: string) {
  const requests: ModelRequest[] = [];
  const replies: Reply[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      if (request.headers.authorization !== `Bearer ${key}`) return void response.writeHead(401).end(JSON.stringify({ error: { message: `키가 틀림: ${request.headers.authorization}` } }));
      if (request.url === '/v1/models') return void response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'small' }, { id: 'large' }] }));
      let body = '';
      for await (const chunk of request) body += String(chunk);
      const asked = JSON.parse(body) as ModelRequest;
      requests.push(asked);
      const reply = replies.shift() ?? { text: ['정해 둔 답이 없음'] };
      if ('status' in reply) return void response.writeHead(reply.status).end('{"error":{"message":"안 됨"}}');
      response.writeHead(200, { 'content-type': 'text/event-stream', 'x-ratelimit-remaining-requests': '45', 'x-ratelimit-limit-requests': '60' });
      const send = (value: unknown) => response.write(`data: ${typeof value === 'string' ? value : JSON.stringify(value)}\n\n`);
      if ('call' in reply) send({ choices: [{ delta: { tool_calls: [{ index: 0, id: `c${requests.length}`, function: { name: reply.call.name, arguments: JSON.stringify(reply.call.input(asked)) } }] } }] });
      else for (const text of reply.text) {
        if (reply.delayMs) await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
        send({ choices: [{ delta: { content: text } }] });
      }
      send({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 10 } });
      send('[DONE]');
      response.end();
    })().catch((error: unknown) => {
      // 까닭을 남기지 않으면 앱에는 「fetch failed」만 보인다
      console.error('가짜 모델 서버가 답을 만들지 못함', error, JSON.stringify(requests.at(-1)?.messages.slice(-2)).slice(0, 1_500));
      response.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    requests,
    replies,
    close: () => (server.closeAllConnections(), server.close()),
  };
}
