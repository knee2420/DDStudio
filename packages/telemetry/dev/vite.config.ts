import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { harnessApi } from './harnessApi';

export default defineConfig({ root: 'dev', plugins: [react(), harnessApi()], server: { port: 5186, strictPort: true } });
