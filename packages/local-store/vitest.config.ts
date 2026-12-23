import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { sandboxStoreApi } from './dev/sandboxApi';

// *.test.ts = Node(실제 SQLite), *.browser.test.tsx = Chromium(화면 → /api/store → 실제 SQLite)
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
        // dir을 주지 않으면 실행마다 새 임시 폴더를 쓴다 (.sandbox를 건드리지 않는다)
        plugins: [react(), sandboxStoreApi()],
        test: {
          name: 'browser',
          // 모든 화면 테스트가 DB 하나를 비우고 쓰므로 파일을 차례로 돌린다
          fileParallelism: false,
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
