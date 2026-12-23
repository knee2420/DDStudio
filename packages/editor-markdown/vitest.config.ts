import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// 테스트 위치: export와 StarterKit 기능은 패키지의 test/, contrib는 각자 폴더 안의 test/ (VS Code contrib/<기능>/test와 같다)
// 어디서 도는지는 파일 이름으로 정한다: *.test.ts = Node, *.browser.test.tsx = Chromium
export default defineConfig({
  test: {
    projects: [
      {
        // DOM 없이 Node에서 돈다
        test: {
          name: 'common',
          // style.test.ts가 원문을 읽는다. 적지 않으면 CSS는 빈 글자로 온다
          css: { include: [/\.css/] },
          environment: 'node',
          // 여러 패키지를 함께 돌리면 처음 불러오는 데 5초를 넘길 수 있다
          testTimeout: 15_000,
          include: ['test/**/*.test.ts', 'src/contrib/*/test/**/*.test.ts'],
        },
      },
      {
        // 실제 Chromium에서 돈다 (선택 영역, 입력, 화면)
        plugins: [react()],
        // 테스트 도중에 처음 만나면 Vite가 다시 묶느라 화면을 새로 고친다
        optimizeDeps: { include: ['@tiptap/extension-mathematics', 'katex', 'mermaid'] },
        test: {
          name: 'browser',
          // 다른 파일과 함께 돌아 느려질 때도 화면이 바뀌기를 기다린다
          testTimeout: 40_000,
          expect: { poll: { timeout: 4000 } },
          include: ['test/**/*.browser.test.tsx', 'src/contrib/*/test/**/*.browser.test.tsx'],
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
