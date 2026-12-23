import react from '@vitejs/plugin-react';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import type { FileSystemProvider } from '../src/core/providerRegistry';
import { FileSystemError } from '../src/core/errors';
import { createLocalLightProvider } from '../src/node';

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function sandboxFsMiddleware(): Plugin {
  let providerPromise: Promise<FileSystemProvider> | null = null;
  const sandboxRoot = path.resolve(import.meta.dirname, '..', '.sandbox');

  const getProvider = () => {
    if (!providerPromise) {
      providerPromise = createLocalLightProvider({ rootDir: sandboxRoot }).then(async (p) => {
        if (!(await p.exists('README.md'))) {
          await p.writeFile('README.md', '# DDStudio .sandbox/\n\n실제 디스크(LocalLightProvider) 기반 샌드박스 워크스페이스입니다.\n');
        }
        if (!(await p.exists('docs/spec.md'))) {
          await p.writeFile('docs/spec.md', '# Sandbox Spec\n\n이 파일은 write-file-atomic + chokidar로 보호됩니다.\n');
        }
        return p;
      });
    }
    return providerPromise;
  };

  return {
    name: 'ddstudio-filesystem-sandbox',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.once('close', () => {
        if (providerPromise) {
          void providerPromise.then((p) => p.dispose());
        }
      });

      server.middlewares.use('/api/fs', async (req, res) => {
        try {
          const url = new URL(req.url ?? '/', 'http://localhost');
          const provider = await getProvider();

          if (req.method === 'GET' && url.pathname === '/list') {
            const entries = await provider.listDir(url.searchParams.get('path') ?? '', { recursive: url.searchParams.get('recursive') === 'true' });
            return sendJson(res, 200, { entries });
          }

          if (req.method === 'GET' && url.pathname === '/read') {
            const p = url.searchParams.get('path') ?? '';
            const file = await provider.readFile(p);
            return sendJson(res, 200, file);
          }

          if (req.method === 'POST' && url.pathname === '/write') {
            const body = await readJsonBody(req);
            const stat = await provider.writeFile(String(body.path ?? ''), String(body.content ?? ''), {
              expectedVersion: typeof body.expectedVersion === 'string' ? body.expectedVersion : undefined,
              createOnly: Boolean(body.createOnly),
            });
            return sendJson(res, 200, stat);
          }

          if (req.method === 'POST' && url.pathname === '/rename') {
            const body = await readJsonBody(req);
            await provider.rename(String(body.oldPath ?? ''), String(body.newPath ?? ''));
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && url.pathname === '/mkdir') {
            const body = await readJsonBody(req);
            await provider.mkdir(String(body.path ?? ''));
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && url.pathname === '/trash') {
            const body = await readJsonBody(req);
            await provider.moveToTrash(String(body.path ?? ''));
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'GET' && url.pathname === '/events') {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            const unsub = provider.watch(null, (events) => {
              res.write(`data: ${JSON.stringify(events)}\n\n`);
            });
            req.on('close', unsub);
            return;
          }

          sendJson(res, 404, { code: 'NOT_FOUND', message: 'Unknown sandbox endpoint' });
        } catch (err) {
          if (err instanceof FileSystemError) {
            const status = err.code === 'CONFLICT' ? 409 : err.code === 'NOT_FOUND' ? 404 : 400;
            return sendJson(res, status, {
              code: err.code,
              message: err.message,
              path: err.path,
              currentVersion: err.currentVersion,
            });
          }
          sendJson(res, 500, { code: 'IO_ERROR', message: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}

export default defineConfig({
  root: 'dev',
  plugins: [react(), sandboxFsMiddleware()],
});
