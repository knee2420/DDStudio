import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { koreanFont } from './koreanFont';

export default defineConfig({
  root: 'dev',
  plugins: [react(), koreanFont()],
  server: { port: 5181, strictPort: true },
});
