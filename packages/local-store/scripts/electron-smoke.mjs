// 실제 Electron main 프로세스에서 DB 열기·쓰기·백업·다시 열기를 확인한다.
// better-sqlite3나 Electron 버전을 바꿨을 때, 그리고 배포 전에 돌린다. (`pnpm --filter local-store test:electron`)
import electronPath from 'electron';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

const root = join(import.meta.dirname, '..');
// 묶은 파일이 이 패키지의 node_modules에서 better-sqlite3를 찾도록 패키지 안에 둔다
const outDir = join(root, '.sandbox', 'electron-smoke');
const dir = mkdtempSync(join(tmpdir(), 'local-store-electron-'));

try {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    build: {
      ssr: join(root, 'test/electron/main.ts'),
      outDir,
      emptyOutDir: true,
      rollupOptions: { external: ['electron'], output: { entryFileNames: 'main.mjs' } },
    },
  });

  const env = { ...process.env, LOCAL_STORE_SMOKE_DIR: dir };
  delete env.ELECTRON_RUN_AS_NODE;
  const run = spawnSync(electronPath, [join(outDir, 'main.mjs')], { env, stdio: 'inherit', timeout: 60_000 });

  const resultFile = join(dir, 'result.json');
  const result = existsSync(resultFile)
    ? JSON.parse(readFileSync(resultFile, 'utf8'))
    : { ok: false, error: `결과 없이 끝났습니다 (exit=${run.status}, signal=${run.signal}, ${run.error?.message ?? ''})` };
  console.log(result.ok ? 'Electron 확인 통과:' : 'Electron 확인 실패:', result);
  process.exitCode = result.ok ? 0 : 1;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
