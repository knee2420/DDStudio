import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { readSpecNames } from './specNames.ts';

interface ToolboxConfig {
  /** 왼쪽 트리에 보일 폴더 */
  folder: string;
  /** 이름을 읽어 올 스펙 아웃라인 */
  spec?: string;
}

/** 이 컴퓨터의 폴더를 화면에 이어 주는 작은 서버. 개발 서버에 붙어서 돈다. */
export function toolboxServer(appDir: string): Plugin {
  return {
    name: 'toolbox-server',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.VITEST) return;
      const config = readConfig(appDir);
      if (!existsSync(config.folder)) throw new Error(`toolbox.local.json의 folder를 찾을 수 없습니다: ${config.folder}`);
      const { createLocalLightProvider, FileSystemError, pickFolder } = (await server.ssrLoadModule('/server/packages.ts')) as typeof import('./packages');
      let files = await createLocalLightProvider({ rootDir: config.folder });
      const closing = new AbortController();
      server.httpServer?.once('close', () => {
        closing.abort();
        void files.dispose();
      });
      const watchers = new Set<ServerResponse>();

      const useFolder = async (folder: string) => {
        if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`폴더를 찾을 수 없습니다: ${folder}`);
        const old = files;
        files = await createLocalLightProvider({ rootDir: folder });
        config.folder = folder;
        if (!process.env.TOOLBOX_FOLDER) await writeFile(join(appDir, 'toolbox.local.json'), `${JSON.stringify(config, null, 2)}\n`);
        // 열려 있는 화면은 모두 새 폴더로 다시 연다
        for (const watcher of watchers) watcher.end('event: folder\ndata: \n\n');
        await old.dispose();
      };

      const routes: Record<string, (input: Record<string, string>) => Promise<unknown>> = {
        list: ({ path }) => files.listDir(path),
        read: ({ path }) => files.readFile(path),
        write: ({ path, content, version }) => files.writeFile(path, content, version ? { expectedVersion: version } : { createOnly: true }),
        mkdir: ({ path }) => files.mkdir(path),
        rename: ({ from, to }) => files.rename(from, to),
        copy: ({ from, to }) => files.copy(from, to),
        trash: ({ path }) => files.moveToTrash(path),
        folder: async () => config.folder,
        pickFolder: () => pickFolder(config.folder, closing.signal),
        useFolder: ({ folder }) => useFolder(folder),
        names: async () => (config.spec ? readSpecNames(JSON.parse(await readFile(config.spec, 'utf8')).rootNodes) : []),
      };

      server.middlewares.use('/api', async (req, res) => {
        const name = (req.url ?? '').slice(1).split('?')[0];
        if (name === 'events' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' });
          res.write(':\n\n');
          const stop = files.watch(null, (events) => res.write(`data: ${JSON.stringify(events)}\n\n`));
          watchers.add(res);
          res.on('close', () => {
            watchers.delete(res);
            stop();
          });
          return;
        }
        // 다른 웹사이트가 이 주소로 몰래 보내지 못하게 한다. 이 머리말은 우리 화면만 붙일 수 있다
        if (req.method !== 'POST' || req.headers['x-toolbox'] !== '1') return send(res, 403, { code: 'PERMISSION_DENIED', message: '허락되지 않은 요청입니다.' });
        const route = Object.hasOwn(routes, name) ? routes[name] : undefined;
        if (!route) return send(res, 404, { code: 'NOT_FOUND', message: `없는 기능입니다: ${name}` });
        try {
          send(res, 200, (await route(await readBody(req))) ?? null);
        } catch (error) {
          const code = error instanceof FileSystemError ? error.code : 'IO_ERROR';
          send(res, 400, { code, message: error instanceof Error ? error.message : String(error) });
        }
      });
    },
  };
}

function readConfig(appDir: string): ToolboxConfig {
  // 시험할 때 진짜 폴더를 건드리지 않게 다른 폴더를 줄 수 있다
  if (process.env.TOOLBOX_FOLDER) return { folder: process.env.TOOLBOX_FOLDER };
  const file = join(appDir, 'toolbox.local.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as ToolboxConfig;
  const folder = join(appDir, '.sandbox');
  mkdirSync(folder, { recursive: true });
  return { folder };
}

async function readBody(req: IncomingMessage): Promise<Record<string, string>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, string>;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
