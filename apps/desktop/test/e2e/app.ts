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

/** 개발 서버가 `out`을 쓰는 동안에는 다른 곳에 빌드하고 그 폴더를 적는다 */
const entry = process.env['DDSTUDIO_E2E_OUT'] ? join(process.env['DDSTUDIO_E2E_OUT'], 'main/main.js') : '.';

/** 빌드한 앱을 임시 폴더로 켠다. 창은 보이지 않는다 */
export async function launchApp(files: Record<string, string | Uint8Array>, options: { args?: string[]; copy?: Record<string, string>; /** 들어갈 개발용 계정의 요금제. null이면 로그인하지 않는다. 비우면 모두 되는 것 */ plan?: 'free' | 'basic' | 'pro' | 'premium' | null; env?: Record<string, string> } = {}): Promise<RunningApp> {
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
    const electron = await _electron.launch({ cwd: root, args: [entry, `--user-data-dir=${join(folder, 'data')}`, `--folder=${vault}`, '--headless-window', ...(options.plan === null ? [] : [`--dev-plan=${options.plan ?? 'premium'}`]), ...(options.args ?? [])], ...(options.env && { env: { ...(process.env as Record<string, string>), ...options.env } }) });
    const page = await electron.firstWindow();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(`${message.text()} ${message.location().url}`.trim()));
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

/** 맨 위 메뉴의 「보기」를 편다 */
export async function openViewMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: /메뉴$/ }).first().click();
  await page.getByRole('menuitem', { name: '보기', exact: true }).hover();
  await page.getByRole('menuitem', { name: /에이전트 설정/ }).waitFor();
}
/** 들여다보기 탭을 열어 점검의 결과를 읽는다. 이름은 점검의 id */
/** 부탁을 주면 그 일의 것이 보일 때까지 기다린다 */
export async function openTrace(page: Page, prompt = ''): Promise<Record<string, string>> {
  await openViewMenu(page);
  await page.getByRole('menuitem', { name: '에이전트 들여다보기' }).click();
  await page.locator('.app-trace').getByRole('button', { name: '새로 읽기' }).click();
  // 끝났다는 줄은 답이 보인 바로 뒤에 적힌다
  return until(async () => {
    const isShown = (await page.locator('.app-trace').getByRole('combobox', { name: '맡긴 일' }).innerText()).includes(prompt);
    const found = Object.fromEntries(await page.locator('.app-trace [data-check]').evaluateAll((rows) => (rows as unknown as { dataset: { check: string; verdict: string } }[]).map(({ dataset }) => [dataset.check, dataset.verdict])));
    if (!isShown || found['end'] !== 'ok') {
      await page.locator('.app-trace').getByRole('button', { name: '새로 읽기' }).click();
      throw new Error(`아직 끝나지 않음: ${JSON.stringify(found)}`);
    }
    return found;
  });
}

/** 「작업」에 남은 것. 최근 것부터 */
export const askedWorks = async (page: Page, label: string): Promise<{ title: string; status: string }[]> => {
  const { jobs } = (await callHost(page, 'workbench.background.list', {})) as { jobs: { label: string; title: string; status: string }[] };
  return jobs.filter((job) => job.label === label).map(({ title, status }) => ({ title, status }));
};
