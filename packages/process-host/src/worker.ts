// 하위 프로세스에서 쓰는 입구. Node가 묶지 않고 바로 실행할 수도 있어 상대 경로에 .ts를 적는다.
import type { MessagePort } from 'node:worker_threads';
import {
  createMessageConnection,
  IPCMessageReader,
  IPCMessageWriter,
  PortMessageReader,
  PortMessageWriter,
  type MessageConnection,
} from 'vscode-jsonrpc/node';
import { toNodePort } from './adapter/portShim.ts';
import { PING, PORT_HANDSHAKE, SHUTDOWN } from './core/protocol.ts';

export interface WorkerContext {
  signal: AbortSignal;
  notify: (method: string, params?: unknown) => void;
}
export type WorkerHandlers = Record<string, (params: any, context: WorkerContext) => unknown>;

type ParentPort = Parameters<typeof toNodePort>[0] & {
  once(event: 'message', listener: (event: { data: { type?: string }; ports: (Parameters<typeof toNodePort>[0] & { start(): void })[] }) => void): void;
};

/** 요청을 처리하기 시작한다. 부모가 사라지면 스스로 끝나 남지 않는다. */
export function serveProcess(handlers: WorkerHandlers, options: { onShutdown?: () => unknown } = {}): void {
  const parentPort = (process as { parentPort?: ParentPort }).parentPort;
  if (parentPort) {
    parentPort.once('message', ({ data, ports: [port] }) => {
      if (data.type !== PORT_HANDSHAKE || !port) throw new Error('통신 포트를 받지 못했습니다');
      const nodePort: MessagePort = toNodePort(port);
      port.on('close', () => process.exit(0));
      serve(createMessageConnection(new PortMessageReader(nodePort), new PortMessageWriter(nodePort)));
      port.start();
    });
    return;
  }
  if (!process.send) throw new Error('process-host가 띄운 프로세스에서만 부를 수 있습니다');
  process.once('disconnect', () => process.exit(0));
  serve(createMessageConnection(new IPCMessageReader(process), new IPCMessageWriter(process)));

  function serve(connection: MessageConnection) {
    const notify = (method: string, params: unknown = null) => void connection.sendNotification(method, params).catch(() => undefined);
    connection.onRequest(PING, () => 'pong');
    connection.onRequest(SHUTDOWN, async () => {
      await options.onShutdown?.();
      // 응답을 보낸 뒤에 끝난다
      setTimeout(() => process.exit(0), 20);
      return null;
    });
    for (const [method, handler] of Object.entries(handlers)) {
      connection.onRequest(method, async (params, token) => {
        const abort = new AbortController();
        token.onCancellationRequested(() => abort.abort());
        return (await handler(params, { signal: abort.signal, notify })) ?? null;
      });
    }
    connection.listen();
  }
}
