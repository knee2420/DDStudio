import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { toolboxServer } from './server/toolboxServer.ts';

export default defineConfig({
  plugins: [react(), toolboxServer(import.meta.dirname)],
  server: { host: '127.0.0.1', port: 5190, strictPort: true },
});
