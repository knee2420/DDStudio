import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { processSandboxApi } from './sandboxApi';

export default defineConfig({
  root: 'dev',
  plugins: [react(), processSandboxApi()],
  server: { port: 5178, strictPort: true },
});
