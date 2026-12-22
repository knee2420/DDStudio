import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// *.test.ts = Node(토큰·스타일·규약 검사), *.browser.test.tsx = Chromium(접근성·키보드·동작 검사)
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'node',
          css: { include: [/\.css/] },
          environment: 'node',
          include: ['test/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'browser',
          testTimeout: 40_000,
          expect: { poll: { timeout: 4000 } },
          include: ['test/**/*.browser.test.tsx'],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
