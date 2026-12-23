import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Workspace Layout Storybook & Live Demo. packages/workspace-layout에서 `pnpm dev:page`로 연다.
export default defineConfig({
  root: 'dev',
  plugins: [react()],
});
