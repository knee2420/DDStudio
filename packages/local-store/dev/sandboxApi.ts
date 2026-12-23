import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { LocalStoreError, openLocalStore, STORE_TABLES, type LocalStore, type StoreTable, type TaskClaim } from '../src/node';
import { runMigrationLab } from './migrationLab';
import { LAB_SCENARIOS, type LabScenario, type QueueState } from './sandboxContract';

export interface SandboxStoreApiOptions {
  /** DB를 둘 폴더. 없으면 실행마다 새 임시 폴더를 만들고 서버가 닫힐 때 지운다 */
  dir?: string;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

const SANDBOX_LEASE_MS = 30_000;
const SANDBOX_WORKSPACE = 'sandbox';
const SAMPLE_CONVERSATIONS: [title: string, texts: string[]][] = [
  ['출시 일정', ['출시가 언제죠?', '2027년 2월 3일입니다.\n그 전에 서명을 확인하세요.']],
  ['문서 정리', ['회의록을 요약해 주세요', '세 가지 결정이 있었습니다.\n출시 전 점검표를 만들기로 했습니다.']],
  ['빈 대화', []],
];

/** 화면이 부르는 /api/store/*. 정해진 동작만 열고 임의 SQL은 받지 않는다. */
export function sandboxStoreApi(options: SandboxStoreApiOptions = {}): Plugin {
  let dirPromise: Promise<string> | null = null;
  let store: LocalStore | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  const getDir = () => (dirPromise ??= options.dir ? Promise.resolve(options.dir) : mkdtemp(join(tmpdir(), 'local-store-')));
  const getStore = async () => {
    const dir = await getDir();
    return (store ??= await openLocalStore({ dbPath: join(dir, 'store.db'), backupDir: join(dir, 'backups') }));
  };
  const closeStore = async () => {
    const open = store;
    store = null;
    await open?.close();
  };
  // 초기화하는 동안 조회가 끼어들지 않도록 요청을 하나씩 처리한다
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  };

  const readClaim = async (req: IncomingMessage): Promise<TaskClaim> => {
    const { id, attempts } = await readJsonBody(req);
    return { id: String(id), attempts: Number(attempts) };
  };

  const routes: Record<string, (req: IncomingMessage, url: URL) => Promise<unknown>> = {
    'GET /overview': async () => (await getStore()).diagnostics.overview(),
    'GET /table': async (_req, url) => {
      const name = url.searchParams.get('name') as StoreTable;
      if (!STORE_TABLES.includes(name)) throw new LocalStoreError('IO_ERROR', `모르는 테이블입니다: ${name}`);
      return { rows: (await getStore()).diagnostics.readTable(name) };
    },
    'POST /sample': async () => {
      const { conversations } = await getStore();
      const id = crypto.randomUUID();
      const session = await conversations.createSession({ id, title: `샘플 대화 ${id.slice(0, 4)}` });
      await conversations.appendMessage({ id: crypto.randomUUID(), sessionId: id, role: 'user', payload: { text: '안녕하세요' } });
      await conversations.appendMessage({ id: crypto.randomUUID(), sessionId: id, role: 'assistant', payload: { text: '반갑습니다' } });
      return session;
    },
    'GET /sessions': async () => ({ sessions: await (await getStore()).conversations.listSessions() }),
    'GET /messages': async (_req, url) => ({
      messages: await (await getStore()).conversations.listMessages(url.searchParams.get('session') ?? '', { limit: 1000 }),
    }),
    'POST /sample-set': async () => {
      const { conversations } = await getStore();
      for (const [title, texts] of SAMPLE_CONVERSATIONS) {
        const sessionId = crypto.randomUUID();
        await conversations.createSession({ id: sessionId, title });
        for (const [i, text] of texts.entries()) {
          await conversations.appendMessage({ id: `${sessionId}-${i}`, sessionId, role: i % 2 ? 'assistant' : 'user', payload: { text } });
        }
      }
      return { ok: true };
    },
    'POST /rename-session': async (req) => {
      const { id, title } = await readJsonBody(req);
      if (!(await (await getStore()).conversations.renameSession(String(id), String(title)))) {
        throw new LocalStoreError('IO_ERROR', '이미 지워진 대화입니다');
      }
      return { ok: true };
    },
    'GET /workspace': async () => ({ snapshot: await (await getStore()).workspaces.get(SANDBOX_WORKSPACE) }),
    'POST /workspace': async (req) => {
      const { layoutJson, recentDocuments } = await readJsonBody(req);
      const { workspaces } = await getStore();
      if (typeof layoutJson === 'string') await workspaces.saveLayout(SANDBOX_WORKSPACE, layoutJson);
      if (Array.isArray(recentDocuments)) await workspaces.saveRecentDocuments(SANDBOX_WORKSPACE, recentDocuments.map(String));
      return { ok: true };
    },
    // DB 파일을 닫는다. 다음 요청이 파일을 다시 연다
    'POST /restart': async () => {
      await closeStore();
      return { ok: true };
    },
    'POST /delete-session': async (req) => {
      const { id } = await readJsonBody(req);
      return { deleted: await (await getStore()).conversations.deleteSession(String(id)) };
    },
    'GET /tasks': async (): Promise<QueueState> => {
      const { tasks } = await getStore();
      const list = await tasks.list({ limit: 50 });
      return {
        now: Date.now(),
        tasks: await Promise.all(list.map(async (task) => ({ ...task, runs: await tasks.listRuns(task.id) }))),
      };
    },
    'POST /tasks/enqueue': async (req) => {
      const { idempotencyKey } = await readJsonBody(req);
      return (await getStore()).tasks.enqueue({
        id: crypto.randomUUID(),
        kind: 'sandbox.demo',
        payload: { text: '샘플 작업' },
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
      });
    },
    'POST /tasks/claim': async () => ({ task: await (await getStore()).tasks.claimNext({ leaseMs: SANDBOX_LEASE_MS }) }),
    'POST /tasks/complete': async (req) => ({ ok: await (await getStore()).tasks.complete(await readClaim(req)) }),
    'POST /tasks/fail': async (req) => ({
      task: await (await getStore()).tasks.fail(await readClaim(req), '샌드박스에서 실패시켰습니다'),
    }),
    'POST /tasks/cancel': async (req) => ({ ok: await (await getStore()).tasks.cancel((await readClaim(req)).id) }),
    // 결과를 적지 않은 채 닫았다 다시 열고, 앱 시작 때처럼 회수한다
    'POST /tasks/restart': async () => {
      await closeStore();
      return (await getStore()).tasks.recover('all');
    },
    'POST /backup': async () => ({ file: await (await getStore()).backup() }),
    'POST /reset': async () => {
      await closeStore();
      const dir = await getDir();
      for (const suffix of ['', '-wal', '-shm']) await rm(join(dir, `store.db${suffix}`), { force: true });
      return (await getStore()).diagnostics.overview();
    },
    'POST /migration-lab': async (req) => {
      const { scenario } = await readJsonBody(req);
      if (!LAB_SCENARIOS.includes(scenario as LabScenario)) throw new LocalStoreError('IO_ERROR', '모르는 시나리오입니다.');
      return runMigrationLab(join(await getDir(), 'migration-lab'), scenario as LabScenario);
    },
  };

  return {
    name: 'ddstudio-local-store-sandbox',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/store', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const route = routes[`${req.method} ${url.pathname}`];
        if (!route) return sendJson(res, 404, { code: 'NOT_FOUND', message: '없는 주소입니다.' });
        enqueue(() => route(req, url)).then(
          (payload) => sendJson(res, 200, payload),
          (error: unknown) => {
            const known = error instanceof LocalStoreError;
            sendJson(res, known ? 400 : 500, {
              code: known ? error.code : 'IO_ERROR',
              message: error instanceof Error ? error.message : String(error),
            });
          },
        );
      });
    },
    // vite는 서버를 닫을 때 buildEnd를 부른다
    async buildEnd() {
      await enqueue(async () => {
        await closeStore();
        if (!options.dir && dirPromise) {
          const dir = await dirPromise;
          dirPromise = null;
          await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        }
      });
    },
  };
}
