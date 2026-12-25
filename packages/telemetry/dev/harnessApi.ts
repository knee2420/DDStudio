import { devApi } from 'dev-book/server';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

type Harness = typeof import('./harness');

/** 다른 패키지의 TypeScript 원본을 쓰므로 vite로 읽는다. 화면을 내는 서버의 설정과 섞이지 않게 따로 띄운다 */
async function loadHarness() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = await createServer({ configFile: false, root, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } });
  const harness = (await server.ssrLoadModule('/dev/harness.ts')) as Harness;
  return { harness, close: async () => (harness.dispose(), await server.close()) };
}

/** 개발 서버(Node)를 agent 본체로 삼는다. 화면과 다른 프로세스이고, 실제 ADK가 돈다 */
export const harnessApi = () =>
  devApi({
    base: '/api/harness',
    create() {
      let loading: ReturnType<typeof loadHarness> | undefined;
      const load = () => (loading ??= loadHarness());
      return {
        dispose: async () => (await loading)?.close(),
        handlers: {
          /** 처음에는 몇 초 걸린다. 재는 일에 섞이지 않게 먼저 부른다 */
          prepare: async () => void (await load()),
          run: async (input: Parameters<Harness['run']>[0]) => (await load()).harness.run(input),
        },
      };
    },
  });
