import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { loginSandboxApi } from './loginSandboxApi';

export default defineConfig({ root: 'dev', plugins: [react(), loginSandboxApi()], server: { port: 5193, strictPort: true } });
