import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 스토리북형 카탈로그. packages/design-kit에서 `pnpm dev:page`로 연다.
export default defineConfig({
  root: 'dev',
  plugins: [react()],
});
