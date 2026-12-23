import { CancellationTokenSource, createMessageConnection, ParameterStructures, Trace, type MessageReader, type MessageWriter } from 'vscode-jsonrpc/node';
import { PROGRESS } from '../core/protocol';
import type { ProcessLink, TraceEntry } from '../core/types';

/** vscode-jsonrpc 연결을 ProcessLink의 통신 부분으로 바꾼다. */
export function createRpcLink(
  reader: MessageReader,
  writer: MessageWriter,
  onTrace: ((entry: TraceEntry) => void) | undefined,
): Pick<ProcessLink, 'request' | 'notify' | 'onNotification'> & { dispose: () => void } {
  const connection = createMessageConnection(reader, writer);
  // 프로세스가 죽을 때 쓰던 메시지가 실패하는 것은 onExit이 처리한다
  connection.onError(() => undefined);
  if (onTrace) void connection.trace(Trace.Verbose, { log: (message: string, data?: string) => onTrace({ message, data }) });
  const progress = new Map<number, (value: unknown) => void>();
  let lastId = 0;
  connection.onNotification(PROGRESS, (id: number, value: unknown) => progress.get(id)?.(value));
  connection.listen();

  return {
    async request(method, params, signal, onProgress) {
      const id = (lastId += 1);
      if (onProgress) progress.set(id, onProgress);
      const source = new CancellationTokenSource();
      const cancel = () => source.cancel();
      signal.addEventListener('abort', cancel);
      try {
        return await connection.sendRequest(method, ParameterStructures.byPosition, params, id, source.token);
      } finally {
        signal.removeEventListener('abort', cancel);
        source.dispose();
        progress.delete(id);
      }
    },
    notify(method, params) {
      connection.sendNotification(method, ParameterStructures.byPosition, params).catch(() => undefined);
    },
    onNotification(handler) {
      connection.onNotification((method, ...params) => handler(method, params[0]));
    },
    dispose: () => connection.dispose(),
  };
}
