import { FileSystemError } from 'filesystem';
import { createLocalLightProvider } from 'filesystem/node';
import { baseTables, joinMigrations, openLocalStore, pieceTables, recordTables } from 'local-store/node';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createOrchestration, type RunState, type StepSpec } from 'orchestration';
import { createVersionControl } from 'version-control';
import { createBackgroundTasks, TaskError } from '../../src/index';
import { diskStore, JOB_TABLES } from '../world/diskStore';
import { runAgent, type AgentInput, type Call } from './agent';
import { createCopies, hostOf, saveWhole } from './copies';

export function randomFrom(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { int: (n: number) => Math.floor(next() * n), chance: (p: number) => next() < p };
}

const FOLDERS = ['가', '나', '다'];
const PER_FOLDER = 2;
const LINES = 8;
const NEVER = 'X';

export interface WorkshopPlan {
  steps: StepSpec[];
  maxRunning: number;
}

/** 씨앗이 같으면 같은 계획이다. 일마다 제 이름을 글에 남겨, 끝난 뒤 하나하나 찾아볼 수 있다 */
export function planOf(seed: number): WorkshopPlan {
  const { int, chance } = randomFrom(seed);
  const steps = Array.from({ length: 9 + int(6) }, (_, i): StepSpec => {
    const id = `s${i}`;
    const folder = FOLDERS[int(FOLDERS.length)]!;
    const path = `${folder}/${int(PER_FOLDER)}.md`;
    const mark = (to = path): Call => ({ tool: 'mark_line', input: { path: to, line: 1 + int(LINES), text: `<${id}>` } });
    const calls: Call[] = [];
    let writes: StepSpec['writes'] = [{ path: chance(0.5) ? folder : path, mode: 'edit' }];
    const kind = int(20);
    if (kind < 10) calls.push(mark());
    else if (kind < 13) {
      calls.push({ tool: 'create_file', input: { path: `${folder}/${id}.md`, text: `새 글 <${id}>` } });
      writes = [{ path: folder, mode: 'edit' }];
    } else if (kind < 15) {
      calls.push({ tool: 'move', input: { from: folder, to: `옮김/${id}` } });
      writes = [{ path: folder, mode: 'whole' }, { path: `옮김/${id}`, mode: 'edit' }];
    } else if (kind < 17) calls.push({ tool: 'convert', input: {} }, mark());
    else if (kind === 17) {
      // 맡지 않은 자리를 고친다. 합쳐지면 안 된다
      calls.push(mark(), { tool: 'create_file', input: { path: `${id}.md`, text: `<${id}${NEVER}>` } });
    } else if (kind === 18) {
      const other = FOLDERS[int(FOLDERS.length)]!;
      calls.push({ tool: 'widen', input: { path: other } }, { tool: 'create_file', input: { path: `${other}/${id}.md`, text: `새 글 <${id}>` } });
    } else calls.push({ tool: 'convert', input: {} }), (writes = []);
    const after = [...new Set(Array.from({ length: int(3) }, () => `s${int(Math.max(1, i))}`))].filter((one) => one !== id);
    return { id, kind: 'agent', input: { calls, ...(chance(0.08) && { failAfter: int(calls.length) }) } satisfies AgentInput, after, writes, evenIfFailed: chance(0.5) };
  });
  return { steps, maxRunning: 2 + int(4) };
}

const paths = (dir: string) => ({ vault: join(dir, 'vault'), app: join(dir, 'app'), copies: join(dir, 'app', 'copies'), state: join(dir, 'app', 'state.json'), person: join(dir, 'app', 'person.log') });

export async function makeVault(dir: string) {
  const { vault, app } = paths(dir);
  mkdirSync(app, { recursive: true });
  for (const folder of FOLDERS) {
    await mkdir(join(vault, folder), { recursive: true });
    for (let i = 0; i < PER_FOLDER; i += 1) await writeFile(join(vault, folder, `${i}.md`), [`# ${folder}${i}`, ...Array.from({ length: LINES }, (_, line) => `${folder}${i}의 ${line}째 줄`)].join('\n'));
  }
}

/** 앱 하나를 켜서 남은 일을 끝까지 한다. 언제 꺼져도 다시 부르면 이어진다. 네 패키지와 디스크는 모두 진짜다 */
export async function runWorkshop(dir: string, seed: number): Promise<RunState> {
  const { vault, app, copies: copiesDir, state: statePath, person: personLog } = paths(dir);
  const files = await createLocalLightProvider({ rootDir: vault, host: { moveToTrash: (path) => rm(path, { recursive: true }) } });
  const host = hostOf(files);
  const copies = createCopies({ host, engine: createVersionControl(), dir: copiesDir });

  const disk = await openLocalStore({ dbPath: join(app, 'store.db'), backupDir: join(app, 'backups'), records: JOB_TABLES, migrations: { v001_jobs: joinMigrations(baseTables, pieceTables, recordTables(JOB_TABLES)) } });
  const tasks = createBackgroundTasks({ resources: { cpu: 2 }, store: diskStore(disk) });
  tasks.register({
    name: 'convert',
    label: '자료 변환',
    parse: (input) => input as { owner: string },
    split: (input) => [{ key: input.owner, input }],
    uses: ['cpu'],
    retry: { times: 3, baseDelayMs: 5 },
    afterRestart: 'continue',
    async run({ owner }, { attempt, signal }) {
      await sleep(20 + (owner.length * 7) % 40, undefined, { signal });
      if (attempt === 1) throw new TaskError('busy', '잠깐 바쁩니다', { temporary: true });
      return { summary: '변환함', result: owner };
    },
  });
  await tasks.open();

  const { steps, maxRunning } = planOf(seed);
  const orchestration = createOrchestration({
    workspaces: copies.workspaces,
    save: (state) => saveWhole(statePath, JSON.stringify(state)),
    allowWiden: async () => true,
    run: async (order, context) => runAgent(order, context, order.workspaceId === null ? null : await copies.filesOf(order.workspaceId), tasks),
  });
  const run = existsSync(statePath) ? orchestration.resume(JSON.parse(readFileSync(statePath, 'utf8')) as RunState) : orchestration.start({ steps, maxRunning }, { id: 'run' });

  // 그동안 사람은 원본을 바로 고친다
  let isOver = false;
  const person = editByHand(files, personLog, seed, () => isOver);
  const state = await run.done;
  isOver = true;
  await person;
  await tasks.close();
  disk.close();
  await files.dispose?.();
  return state;
}

async function editByHand(files: Awaited<ReturnType<typeof createLocalLightProvider>>, log: string, seed: number, isOver: () => boolean) {
  const made = (await readFile(log, 'utf8').catch(() => '')).split('\n').length;
  const { int, chance } = randomFrom(seed * 1_000 + made);
  for (let i = made; i < made + 8 && !isOver(); i += 1) {
    await sleep(int(40));
    const id = `p${made}x${i}`;
    const entries = await files.listDir('', { recursive: true });
    const documents = entries.filter(({ kind }) => kind === 'file');
    const folders = entries.filter(({ kind, path }) => kind === 'directory' && path !== '옮김');
    try {
      if (chance(0.2) && folders.length > 0) {
        await files.rename(folders[int(folders.length)]!.path, `옮김/${id}`);
        continue;
      }
      await appendFile(log, `시작 ${id}\n`);
      if (chance(0.3) && folders.length > 0) await files.writeFile(`${folders[int(folders.length)]!.path}/${id}.md`, `사람의 글 <${id}>`, { createOnly: true });
      else {
        const { path } = documents[int(documents.length)]!;
        const { content, version } = await files.readFile(path);
        const lines = content.split('\n');
        const at = Math.min(lines.length - 1, 1 + int(LINES));
        await files.writeFile(path, lines.map((line, n) => (n === at ? `${line} <${id}>` : line)).join('\n'), { expectedVersion: version });
      }
      await appendFile(log, `끝 ${id}\n`);
    } catch (error) {
      // 그사이 에이전트의 것이 합쳐졌으면 편집기처럼 저장이 거절된다
      if (!(error instanceof FileSystemError)) throw error;
    }
  }
}

/** 끝난 뒤 지켜져 있어야 하는 것. 어긋난 것을 글로 돌려준다 */
export async function inspect(dir: string, state: RunState): Promise<string[]> {
  const { vault, app, copies, person } = paths(dir);
  const problems: string[] = [];
  const found = new Map<string, string[]>();
  const headings = new Map<string, string[]>();
  for (const entry of await readdir(vault, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name).slice(vault.length + 1).replaceAll('\\', '/');
    // 저장하다 꺼진 임시 파일은 숨어 있다가 1분이 지나면 치워진다
    if (/(^|\/)\.~[^/]+\.tmp-[0-9a-f]{12}$/.test(path)) continue;
    if (!path.endsWith('.md')) problems.push(`쓰다 만 파일: ${path}`);
    const text = readFileSync(join(vault, path), 'utf8');
    for (const [, tag] of text.matchAll(/<(\w+)>/g)) found.set(tag!, [...(found.get(tag!) ?? []), path]);
    const heading = /^# (.+)/.exec(text)?.[1];
    if (heading) headings.set(heading, [...(headings.get(heading) ?? []), path]);
  }
  for (const folder of FOLDERS) for (let i = 0; i < PER_FOLDER; i += 1) if (headings.get(`${folder}${i}`)?.length !== 1) problems.push(`처음부터 있던 ${folder}${i}이 ${headings.get(`${folder}${i}`)?.join(', ') ?? '없다'}`);

  for (const { id, status, failure } of state.steps) {
    const { calls } = state.plan.steps.find((step) => step.id === id)!.input as AgentInput;
    const marks = calls.filter(({ input }) => input.text !== undefined).length;
    const wanted = status === 'done' ? marks : 0;
    const count = found.get(id)?.length ?? 0;
    if (!['done', 'failed', 'blocked'].includes(status)) problems.push(`${id}이 끝나지 않았다: ${status}`);
    if (count !== wanted) problems.push(`${id}(${status} ${failure?.message ?? ''})의 글이 ${count}개다: ${found.get(id)?.join(', ') ?? ''}`);
    if (found.has(`${id}${NEVER}`)) problems.push(`${id}이 맡지 않은 곳에 쓴 것이 합쳐졌다`);
    // 일부러 낸 것, 앞의 일이 옮겨서 없는 것, 겹친 것 말고는 실패할 까닭이 없다
    const isExpected = !failure || ['blocked', 'conflict', 'rate_limited'].includes(failure.code) || (failure.code === 'out_of_area' && failure.message.includes(`${id}.md`)) || /찾을 수 없/.test(failure.message);
    if (!isExpected) problems.push(`${id}이 뜻밖에 실패했다: ${failure.code} ${failure.message}`);
  }
  const log = (await readFile(person, 'utf8').catch(() => '')).split('\n');
  for (const line of log) {
    const [what, id] = line.split(' ');
    const count = found.get(id!)?.length ?? 0;
    if (what === '끝' && count !== 1) problems.push(`사람이 고친 ${id}이 ${count}개다`);
    if (what === '시작' && count > 1) problems.push(`사람이 고친 ${id}이 여러 개다`);
  }
  const left = await readdir(join(copies, 'run')).catch(() => []);
  if (left.length > 0) problems.push(`사본이 남았다: ${left.join(', ')}`);

  const disk = await openLocalStore({ dbPath: join(app, 'store.db'), backupDir: join(app, 'backups'), records: JOB_TABLES, migrations: { v001_jobs: joinMigrations(baseTables, pieceTables, recordTables(JOB_TABLES)) } });
  const jobs = (await diskStore(disk).load()) as { owner: string }[];
  disk.close();
  if (new Set(jobs.map(({ owner }) => owner)).size !== jobs.length) problems.push('오래 걸리는 일을 두 번 맡겼다');
  return problems;
}
