import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

/**
 * 개발 서버에서만 화면(index.html) 맨 앞에 디버깅 도구를 넣는다. 빌드 결과에는 들어가지 않는다.
 * 순서가 중요하다: React DevTools → react-scan → 앱(main.tsx).
 */
function devOnlyScripts(): Plugin {
  return {
    name: 'dev-only-scripts',
    apply: 'serve',
    transformIndexHtml: () => [
      { tag: 'script', attrs: { type: 'module', src: './dev/react-devtools.ts' }, injectTo: 'head-prepend' },
      { tag: 'script', attrs: { type: 'module', src: './dev/react-scan.ts' }, injectTo: 'head' },
    ],
  };
}

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react(), devOnlyScripts()],
  },
});
