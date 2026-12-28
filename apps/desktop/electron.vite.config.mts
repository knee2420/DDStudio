import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { HtmlTagDescriptor, Plugin } from 'vite';

function envEnabled(name: string): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  return value === '1' || value === 'true';
}

/**
 * 개발 서버에서만 환경 변수로 켠 디버깅 도구를 화면 맨 앞에 넣는다. 빌드 결과에는 들어가지 않는다.
 * 순서가 중요하다: React DevTools → react-scan → 앱(workbench.ts).
 */
function devOnlyScripts(): Plugin {
  return {
    name: 'dev-only-scripts',
    apply: 'serve',
    transformIndexHtml: () => {
      const tags: HtmlTagDescriptor[] = [];
      if (envEnabled('DDSTUDIO_REACT_DEVTOOLS')) {
        tags.push({ tag: 'script', attrs: { type: 'module', src: './dev/react-devtools.ts' }, injectTo: 'head-prepend' });
      }
      if (envEnabled('DDSTUDIO_REACT_SCAN')) {
        tags.push({ tag: 'script', attrs: { type: 'module', src: './dev/react-scan.ts' }, injectTo: 'head' });
      }
      return tags;
    },
  };
}

/**
 * PDF 엔진은 묶인 자기 파일의 옆에서 embedpdf.wasm을 찾는다. 묶는 도구는 이 파일을 모르므로 직접 옆에 둔다.
 * 없으면 PDF를 열지 못한다.
 */
function pdfEngineFile(): Plugin {
  return {
    name: 'pdf-engine-file',
    generateBundle() {
      // 묶을 때 읽은 엔진 파일의 옆에 원래 것이 있다
      const engine = [...this.getModuleIds()].find((id) => /engine-runtime-wasm32[\\/]lib[\\/]/.test(id));
      if (engine) this.emitFile({ type: 'asset', fileName: 'chunks/embedpdf.wasm', source: readFileSync(join(dirname(engine), 'embedpdf.wasm')) });
    },
  };
}

/** 잰 값마다 적어 고치기 전과 후를 가른다. 커밋하지 않은 것이 있으면 끝에 +가 붙는다 */
function currentCommit(): string {
  try {
    return execFileSync('git', ['describe', '--always', '--dirty=+', '--exclude=*'], { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown';
  }
}

const src = resolve(import.meta.dirname, 'src');

// 저장소 안의 패키지는 devDependencies에 두어 함께 묶고, dependencies에 둔 것(better-sqlite3)은 그대로 불러온다
export default defineConfig({
  main: {
    plugins: [pdfEngineFile()],
    define: { 'process.env.DDSTUDIO_COMMIT': JSON.stringify(currentCommit()) },
    build: {
      // 본체와, 따로 띄우는 일꾼들. 이름은 platform/utilityProcess의 WorkerName과 같다
      rolldownOptions: {
        input: {
          main: resolve(src, 'code/electron-main/main.ts'),
          documentReader: resolve(src, 'platform/documentReader/node/documentReaderWorkerMain.ts'),
          agentHost: resolve(src, 'sessions/sessions.agent.main.ts'),
          webContent: resolve(src, 'platform/webContentExtractor/node/webContentWorkerMain.ts'),
        },
      },
    },
  },
  preload: {
    build: {
      rolldownOptions: { input: { preload: resolve(src, 'base/parts/sandbox/electron-browser/preload.ts') } },
    },
  },
  renderer: {
    root: resolve(src, 'code/electron-browser'),
    build: {
      outDir: resolve(import.meta.dirname, 'out/renderer'),
      rolldownOptions: { input: { workbench: resolve(src, 'code/electron-browser/workbench/workbench.html'), capture: resolve(src, 'code/electron-browser/capture/capture.html') } },
    },
    plugins: [react(), devOnlyScripts()],
  },
});
