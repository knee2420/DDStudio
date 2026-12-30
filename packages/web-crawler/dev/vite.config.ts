import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { crawlerSandboxApi } from './sandboxApi';

export default defineConfig({
  root: 'dev',
  plugins: [react(), crawlerSandboxApi()],
  server: { port: 5205, strictPort: true },
});
