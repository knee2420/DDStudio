import { devApi } from 'dev-book/server';
import { join } from 'node:path';
import { createProcessHost, type ProcessStatus } from '../src/index';
import { nodeProcess } from '../src/node';

export interface SandboxView {
  status: ProcessStatus;
  history: string[];
  trace: string[];
}

/** 화면의 버튼이 실제 하위 프로세스를 움직인다. */
export const processSandboxApi = () =>
  devApi({
    base: '/api/process',
    create() {
      let history: string[] = [];
      let trace: string[] = [];
      const host = createProcessHost({
        launch: nodeProcess({ modulePath: join(import.meta.dirname, 'sandboxWorker.ts') }),
        health: { intervalMs: 500, timeoutMs: 1500 },
        restart: { baseDelayMs: 400 },
        stopTimeoutMs: 1000,
        onTrace: ({ message, data }) => {
          if (message.includes('host/ping')) return;
          trace = [`${message}${data ? `\n${data}` : ''}`, ...trace].slice(0, 30);
        },
      });
      host.onStatusChange((s) => (history = [...history, `${s.state}${s.pid ? ` (pid ${s.pid})` : ''}`].slice(-30)));
      const view = (): SandboxView => ({ status: host.status(), history, trace });
      return {
        dispose: () => host.stop(),
        handlers: {
          view,
          start: () => host.start().then(view),
          stop: () => host.stop().then(view),
          call: ({ method, params }: { method: string; params?: unknown }) => host.request(method, params, { timeoutMs: 5000 }),
          reset: async () => {
            await host.stop();
            history = [];
            trace = [];
          },
        },
      };
    },
  });
