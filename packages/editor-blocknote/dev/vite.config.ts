import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 혼자 띄워 보기 페이지. packages/editor-blocknote에서 `pnpm dev:page`로 연다.
export default defineConfig({
  root: 'dev',
  // editor-markdown(5173), design-kit(5174)의 페이지와 나란히 띄운다
  server: { port: 5175, strictPort: true },
  plugins: [react()],
});
