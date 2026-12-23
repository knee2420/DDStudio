import type { MessagePort } from 'node:worker_threads';

interface ElectronPort {
  on(event: string, listener: (event: { data: unknown }) => void): unknown;
  postMessage(message: unknown): void;
}

/** Electron 포트는 값을 event.data로 준다. vscode-jsonrpc가 아는 Node MessagePort 모양으로 맞춘다. */
export function toNodePort(port: ElectronPort): MessagePort {
  return {
    on: (event: string, listener: (value?: unknown) => void) => port.on(event, (e) => listener(e?.data)),
    postMessage: (message: unknown) => port.postMessage(message),
  } as unknown as MessagePort;
}
