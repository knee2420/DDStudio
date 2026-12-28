import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { agyAcpBridge } from './agyAcpBridge';
import { runtimeSandboxApi } from './sandboxApi';

export default defineConfig({
  root: 'dev',
  plugins: [react(), runtimeSandboxApi(), agyAcpBridge()],
  server: { port: 5179, strictPort: true },
});
