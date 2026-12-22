import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 혼자 띄워 보기 페이지. packages/editor-markdown에서 `pnpm dev:page`로 연다.
export default defineConfig({
  root: 'dev',
  plugins: [react()],
});
