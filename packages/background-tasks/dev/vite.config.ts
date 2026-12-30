import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { tasksSandboxApi } from './sandboxApi';

export default defineConfig({
  root: 'dev',
  plugins: [react(), tasksSandboxApi()],
  server: { port: 5204, strictPort: true },
});
