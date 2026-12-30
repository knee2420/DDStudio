import { devApi, type ApiHandlers } from 'dev-book/server';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { METHODS } from './consoleTypes';

/** 다른 패키지의 TypeScript 원본을 쓰므로 vite로 읽는다. 화면을 내는 서버의 설정과 섞이지 않게 따로 띄운다 */
async function loadSandbox() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({ configFile: false, root, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } });
  const { createSandbox } = (await server.ssrLoadModule('/dev/sandbox.ts')) as typeof import('./sandbox');
  const { dispose, handlers } = createSandbox();
  return { handlers: handlers as ApiHandlers, close: async () => (await dispose(), await server.close()) };
}

/** 화면의 버튼이 진짜 웹 서버와 Electron을 움직인다 */
export const crawlerSandboxApi = () =>
  devApi({
    base: '/api/crawler',
    create() {
      let loading: ReturnType<typeof loadSandbox> | undefined;
      const load = () => (loading ??= loadSandbox());
      return {
        dispose: async () => (await loading)?.close(),
        handlers: Object.fromEntries(METHODS.map((method) => [method, async (input: unknown) => (await load()).handlers[method]!(input)])),
      };
    },
  });
