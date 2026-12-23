// 실제 Electron에서 utilityProcess + MessageChannelMain으로 주고받기·재시작·종료를 확인한다.
// Electron이나 vscode-jsonrpc 버전을 바꿨을 때와 배포 전에 돌린다.
import electronPath from 'electron';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

const root = join(import.meta.dirname, '..');
const outDir = join(root, '.sandbox', 'electron-smoke');
const dir = mkdtempSync(join(tmpdir(), 'process-host-electron-'));

try {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    build: {
      ssr: true,
      outDir,
      emptyOutDir: true,
      rollupOptions: {
        input: { main: join(root, 'test/electron/main.ts'), worker: join(root, 'dev/sandboxWorker.ts') },
        external: ['electron'],
        output: { entryFileNames: '[name].mjs' },
      },
    },
  });
  const env = { ...process.env, SMOKE_DIR: dir };
  delete env.ELECTRON_RUN_AS_NODE;
  const run = spawnSync(electronPath, [join(outDir, 'main.mjs')], { env, stdio: 'inherit', timeout: 60_000 });
  const file = join(dir, 'result.json');
  const result = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { ok: false, error: `결과 없이 끝났습니다 (exit=${run.status}, signal=${run.signal})` };
  console.log(result.ok ? 'Electron 확인 통과:' : 'Electron 확인 실패:', result);
  process.exitCode = result.ok ? 0 : 1;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
