// 작은 앱을 createBuilderConfig로 실제 패키징해 실행한다. 네이티브 모듈이 열리는지, 업데이트를 찾아 받는지 본다.
// electron · electron-builder · electron-updater · better-sqlite3 버전을 바꿨을 때와 배포 전에 돌린다.
// 설치 파일(NSIS)·코드 서명·실제 설치는 확인하지 않는다.
import electronPath from 'electron';
import { build as pack, Platform } from 'electron-builder';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer as createVite, build } from 'vite';

const root = join(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'release-kit-pack-'));
const appDir = join(dir, 'app');
const require_ = (name) => JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'));

// 업데이트 서버 흉내: 버전 정보와, 그 정보의 해시와 같은 파일
const installer = randomBytes(300_000);
const feed = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (/^\/latest(-mac|-linux)?\.yml$/.test(path)) {
    const sha512 = createHash('sha512').update(installer).digest('base64');
    return response.end(`version: 9.9.9\nfiles:\n  - url: app.exe\n    sha512: ${sha512}\n    size: ${installer.length}\npath: app.exe\nsha512: ${sha512}\nreleaseDate: '2026-12-23T00:00:00.000Z'\n`);
  }
  if (path === '/app.exe') return response.end(installer);
  response.writeHead(404).end();
});

try {
  if (process.platform !== 'win32') throw new Error('지금은 Windows에서만 확인합니다');
  mkdirSync(appDir, { recursive: true });
  const nativeVersion = require_('better-sqlite3').version;
  writeFileSync(
    join(appDir, 'package.json'),
    JSON.stringify({ name: 'smoke-app', version: '1.0.0', description: 'smoke', author: 'smoke', type: 'module', main: 'out/main.mjs', dependencies: { 'better-sqlite3': nativeVersion } }),
  );
  cpSync(realpathSync(join(root, 'node_modules/better-sqlite3')), join(appDir, 'node_modules/better-sqlite3'), {
    recursive: true,
    dereference: true,
    filter: (source) => !/[\\/]better-sqlite3[\\/](node_modules|deps|src)([\\/]|$)/.test(source),
  });
  // better-sqlite3가 적어 둔 의존성도 있어야 electron-builder가 목록을 만든다
  const nativeDir = dirname(realpathSync(join(root, 'node_modules/better-sqlite3')));
  for (const name of Object.keys(require_('better-sqlite3').dependencies ?? {})) {
    cpSync(realpathSync(join(nativeDir, name)), join(appDir, 'node_modules', name), { recursive: true, dereference: true });
  }
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    ssr: { noExternal: true, external: ['electron', 'better-sqlite3'] },
    build: { ssr: join(root, 'test/pack/main.ts'), outDir: join(appDir, 'out'), emptyOutDir: true, rollupOptions: { external: ['electron', 'better-sqlite3'], output: { entryFileNames: 'main.mjs' } } },
  });

  // 설정은 TypeScript라 vite로 읽는다
  const loader = await createVite({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false }, appType: 'custom' });
  const { createBuilderConfig } = await loader.ssrLoadModule('/src/build/index.ts');
  await loader.close();
  const config = createBuilderConfig({ appId: 'com.example.smoke', productName: 'Smoke', nativeModules: ['better-sqlite3'], updateUrl: 'https://example.com' });
  await pack({
    projectDir: appDir,
    targets: Platform.WINDOWS.createTarget('dir'),
    publish: 'never',
    config: {
      ...config,
      electronVersion: require_('electron').version,
      // 이미 받은 Electron을 쓰고, 아이콘 편집·서명 도구를 새로 받지 않는다
      electronDist: dirname(electronPath),
      win: { ...config.win, signAndEditExecutable: false },
    },
  });

  // 설치 파일을 만들 때 electron-builder가 넣는 파일. 여기서는 설치 파일을 만들지 않아 직접 넣는다
  writeFileSync(join(appDir, 'dist/win-unpacked/resources/app-update.yml'), 'provider: generic\nurl: https://example.com\nupdaterCacheDirName: smoke-app-updater\n');

  await new Promise((resolve) => feed.listen(0, '127.0.0.1', resolve));
  // 받은 파일이 사용자 폴더가 아니라 임시 폴더에 남게 한다
  const env = { ...process.env, LOCALAPPDATA: join(dir, 'local'), SMOKE_DIR: dir, SMOKE_FEED: `http://127.0.0.1:${feed.address().port}` };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(join(appDir, 'dist/win-unpacked/Smoke.exe'), [], { env, stdio: 'inherit' });
  const timer = setTimeout(() => child.kill(), 40_000);
  const code = await new Promise((resolve) => child.on('exit', resolve).on('error', resolve));
  clearTimeout(timer);

  const file = join(dir, 'result.json');
  const result = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { ok: false, error: `결과 없이 끝났습니다 (${code})` };
  console.log(result.ok ? '패키징 확인 통과:' : '패키징 확인 실패:', result);
  process.exitCode = result.ok ? 0 : 1;
} finally {
  feed.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
