import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { vi } from 'vitest';
import { _electron, type ElectronApplication, type Page } from 'playwright';

export interface RunningApp {
  electron: ElectronApplication;
  page: Page;
  /** 작업 폴더 */
  vault: string;
  /** 화면에서 난 오류. 시험 끝에 비어 있어야 한다 */
  errors: string[];
  /** 창을 닫고 같은 자료로 다시 켠다 */
  restart(): Promise<void>;
  close(): Promise<void>;
}

const root = resolve(import.meta.dirname, '../..');

/** 빌드한 앱을 임시 폴더로 켠다. 창은 보이지 않는다 */
export async function launchApp(files: Record<string, string | Uint8Array>, options: { args?: string[]; copy?: Record<string, string> } = {}): Promise<RunningApp> {
  const folder = mkdtempSync(join(tmpdir(), 'dd-e2e-'));
  const vault = join(folder, '작업 폴더');
  mkdirSync(vault);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(vault, path)), { recursive: true });
    writeFileSync(join(vault, path), content);
  }
  for (const [path, from] of Object.entries(options.copy ?? {})) cpSync(from, join(vault, path));

  const errors: string[] = [];
  const start = async () => {
    const electron = await _electron.launch({ cwd: root, args: ['.', `--user-data-dir=${join(folder, 'data')}`, `--folder=${vault}`, '--headless-window', ...(options.args ?? [])] });
    const page = await electron.firstWindow();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    return { electron, page };
  };
  const app: RunningApp = {
    ...(await start()),
    vault,
    errors,
    async restart() {
      await app.electron.close();
      Object.assign(app, await start());
    },
    async close() {
      await app.electron.close();
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
  return app;
}

/** 될 때까지 다시 본다. 컴퓨터가 바쁠 때도 있어 넉넉히 기다린다 */
export const until = <T>(check: () => T | Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 20_000, interval: 50 });

/** 화면이 쓰는 통로로 본체를 직접 부른다. 앞서 쌓인 기록을 넣을 때 쓴다 */
export const callHost = (page: Page, name: string, input: unknown, to: 'workbench' | 'agent' = 'workbench'): Promise<unknown> =>
  page.evaluate(
    ({ name: contract, input: value, peer }) => {
      interface Bridge { send(envelope: unknown): void; onMessage(listener: (envelope: { peer: string; message: { type: string; id: number; output?: unknown; error?: { message: string } } }) => void): () => void }
      const bridge = (globalThis as unknown as { ddstudio: Bridge }).ddstudio;
      return new Promise((resolve, reject) => {
        const id = 1_000_000 + Math.floor(Math.random() * 1_000_000);
        const stop = bridge.onMessage(({ peer: from, message }) => {
          if (from !== peer || message.type !== 'response' || message.id !== id) return;
          stop();
          if (message.error) reject(new Error(message.error.message));
          else resolve(message.output);
        });
        bridge.send({ peer, message: { type: 'request', id, name: contract, input: value } });
      });
    },
    { name, input, peer: to },
  );

/** 흉내 에이전트에게 한 줄씩 시킨다. 대화 화면을 거치지 않고 도구만 볼 때 쓴다 */
let tasks = 0;
export async function runScript(page: Page, lines: readonly string[], request: Record<string, unknown> = {}): Promise<{ taskId: string; end: () => Promise<{ status: string; activities: { command: string; status: string; text: string; reason: string | null }[] }> }> {
  const taskId = `task_e2e${(tasks += 1)}`;
  const full = {
    taskId, conversationId: 'chat', prompt: lines.join('\n'), context: [], activeDocument: null, openDocuments: [], snapshotIds: [], claimId: null, allowed: [],
    scope: { uris: [], sourceIds: [], web: 'off' }, permission: 'ask', limits: { minutes: 60, rounds: 5, cost: null }, previousReview: [], resume: false, ...request,
  };
  await callHost(page, 'workbench.agent.begin', { request: full });
  const progress = page.evaluate((id) => {
    interface Bridge { onMessage(listener: (envelope: { peer: string; message: { name?: string; input?: { progress: { taskId: string; kind: string } } } }) => void): () => void }
    return new Promise<string>((resolve) => {
      const stop = (globalThis as unknown as { ddstudio: Bridge }).ddstudio.onMessage(({ peer, message }) => {
        const said = message.input?.progress;
        if (peer !== 'agent' || message.name !== 'agent.handleProgress' || said?.taskId !== id || !['done', 'stopped', 'failed'].includes(said.kind)) return;
        stop();
        resolve(said.kind);
      });
    });
  }, taskId);
  // 끝을 보지 않고 앱을 닫는 시험도 있다
  progress.catch(() => undefined);
  await callHost(page, 'agent.invoke', { request: full }, 'agent');
  return {
    taskId,
    async end() {
      const how = await progress;
      const { activities } = (await callHost(page, 'workbench.agent.getActivity', { taskId })) as { activities: { command: string; status: string; text: string; reason: string | null }[] };
      await callHost(page, 'workbench.agent.end', { taskId, how });
      return { status: how, activities };
    },
  };
}
