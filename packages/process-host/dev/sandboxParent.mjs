// 앱을 대신하는 프로세스. 시험에서 강제로 끝내, 뒤에 남는 프로그램이 있는지 본다.
import { registerHooks } from 'node:module';
import { join } from 'node:path';

// 묶지 않은 src를 그대로 읽는다. 우리 코드의 상대 경로에 확장자가 없으면 .ts를 붙인다
registerHooks({
  resolve(specifier, context, next) {
    const ours = specifier.startsWith('.') && !context.parentURL?.includes('/node_modules/');
    return next(ours && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
  },
});
const { createProcessHost } = await import('../src/index.ts');
const { nodeProcess } = await import('../src/node.ts');

const host = createProcessHost({ launch: nodeProcess({ modulePath: join(import.meta.dirname, 'sandboxWorker.ts') }) });
await host.start();
const child = await host.request('spawnChild');
console.log(JSON.stringify([host.status().pid, child]));
setInterval(() => {}, 1000);
