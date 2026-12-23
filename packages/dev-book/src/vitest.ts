import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import type { PluginOption } from 'vite';
import { defineConfig } from 'vitest/config';

/** *.test.ts = Node, *.browser.test.tsx = Chromium. 모든 패키지가 같은 이름과 시간 제한을 쓴다. */
export function bookTests(options: { plugins?: () => PluginOption[]; optimizeDeps?: string[] } = {}) {
  return defineConfig({
    test: {
      projects: [
        {
          test: {
            name: 'node',
            environment: 'node',
            testTimeout: 15_000,
            include: ['test/**/*.test.ts'],
          },
        },
        {
          plugins: [react(), ...(options.plugins?.() ?? [])],
          optimizeDeps: { include: options.optimizeDeps ?? [] },
          test: {
            name: 'browser',
            testTimeout: 40_000,
            expect: { poll: { timeout: 8000 } },
            include: ['test/**/*.browser.test.tsx'],
            browser: { enabled: true, provider: playwright(), headless: true, viewport: { width: 1280, height: 900 }, instances: [{ browser: 'chromium' }] },
          },
        },
      ],
    },
  });
}
