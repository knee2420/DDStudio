import react from '@vitejs/plugin-react';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { checkpointApi } from './checkpointApi';

// packages/version-control에서 `pnpm dev:page`로 연다. 체크포인트는 .sandbox에 남아 껐다 켜도 이어진다.
export default defineConfig({
  root: 'dev',
  plugins: [react(), checkpointApi(join(import.meta.dirname, '..', '.sandbox'))],
});
