import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Version Control Diff & Checkpoint Storybook. packages/version-control에서 `pnpm dev:page`로 연다.
export default defineConfig({
  root: 'dev',
  plugins: [react()],
});
