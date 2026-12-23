import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';
import { sandboxStoreApi } from './sandboxApi';

// Local Store Sandbox 콘솔. packages/local-store에서 `pnpm dev:page`로 연다.
export default defineConfig({
  root: 'dev',
  plugins: [react(), sandboxStoreApi({ dir: path.resolve(import.meta.dirname, '..', '.sandbox') })],
  // 5175는 editor-blocknote가 쓴다
  server: { port: 5176, strictPort: true },
});
