import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { runtimeSandboxApi } from './sandboxApi';

export default defineConfig({
  root: 'dev',
  plugins: [react(), runtimeSandboxApi()],
  server: { port: 5179, strictPort: true },
});
