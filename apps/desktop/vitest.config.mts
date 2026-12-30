import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'node', include: ['test/node/**/*.test.ts'], setupFiles: ['test/node/setupMarkdownEngine.ts'], environment: 'node' } },
      {
        plugins: [react()],
        test: { name: 'browser', include: ['test/browser/**/*.test.{ts,tsx}'], setupFiles: ['test/node/setupMarkdownEngine.ts'], browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }], viewport: { width: 1280, height: 800 } } },
      },
      // 빌드한 앱을 실제 Electron으로 켠다. 한꺼번에 많이 켜면 서로 느려져 엉뚱하게 실패한다
      { test: { name: 'e2e', maxWorkers: 2, include: ['test/e2e/**/*.test.ts'], environment: 'node', testTimeout: 60_000, hookTimeout: 60_000 } },
    ],
  },
});
