import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { RunState } from 'orchestration';
import { build } from 'vite';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { inspect, makeVault, randomFrom, runWorkshop } from '../dev/workshop/workshop';

const SEEDS = Number(process.env.SEEDS ?? 8);
const FROM = Number(process.env.FROM ?? 1);
let built: string;
const newDir = () => mkdtemp(join(tmpdir(), 'ddstudio-workshop-'));
const clear = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

beforeAll(async () => {
  built = await newDir();
  // 바이너리가 든 것은 묶을 수 없어 있는 자리를 가리킨다
  const sqlite = createRequire(fileURLToPath(import.meta.resolve('local-store/node'))).resolve('better-sqlite3');
  await build({
    configFile: false,
    logLevel: 'error',
    root: join(import.meta.dirname, '..'),
    ssr: { noExternal: true, external: ['better-sqlite3'] },
    build: { ssr: 'dev/workshop/main.ts', outDir: built, emptyOutDir: true, minify: false, target: 'node24', rollupOptions: { output: { entryFileNames: 'main.mjs', paths: { 'better-sqlite3': pathToFileURL(sqlite).href } } } },
  });
}, 60_000);
afterAll(() => clear(built));

/** 앱을 띄우고 killAfter가 지나면 강제로 끈다. 스스로 끝났으면 true */
function boot(dir: string, seed: number, killAfter: number | null) {
  return new Promise<boolean>((resolve, reject) => {
    const child = spawn(process.execPath, [join(built, 'main.mjs'), dir, `${seed}`], { stdio: ['ignore', 'ignore', 'pipe'] });
    let errors = '';
    child.stderr.on('data', (chunk: Buffer) => void (errors += chunk.toString()));
    // 준비가 끝나 일을 시작한 뒤부터 센다
    const watching = setInterval(() => {
      if (killAfter === null || !existsSync(join(dir, 'app', 'store.db'))) return;
      clearInterval(watching);
      setTimeout(() => child.kill('SIGKILL'), killAfter);
    }, 5);
    const giveUp = setTimeout(() => child.kill('SIGKILL'), 30_000);
    child.once('exit', (code, signal) => {
      clearInterval(watching);
      clearTimeout(giveUp);
      if (code === 0) resolve(true);
      else if (killAfter !== null && (signal || code === 1) && errors === '') resolve(false);
      else reject(new Error(`앱이 스스로 죽었거나 끝나지 않는다 (${code ?? signal}): ${errors.slice(-1500)}`));
    });
  });
}

it('여러 에이전트와 사람이 진짜 폴더를 함께 고쳐도 잃거나 섞이는 것이 없다', async () => {
  const seen: Record<string, number> = {};
  const count = (what: string) => void (seen[what] = (seen[what] ?? 0) + 1);
  for (let seed = FROM; seed < FROM + SEEDS; seed += 1) {
    const dir = await newDir();
    try {
      await makeVault(dir);
      const state = await runWorkshop(dir, seed);
      expect(await inspect(dir, state), `씨앗 ${seed}`).toEqual([]);
      for (const { status, failure, attempts } of state.steps) {
        count(failure?.code ?? status);
        if (attempts > 1) count('겹쳐서 다시');
      }
    } finally {
      await clear(dir);
    }
  }
  if (process.env.SHOW) process.stdout.write(`${JSON.stringify(seen)}\n`);
  // 겹치는 일이 없으면 시험이 되지 않는다
  expect(seen['겹쳐서 다시']).toBeGreaterThan(0);
}, 90_000);

it('앱을 아무 때나 강제로 꺼도 이어서 하고, 잃거나 두 번 하지 않는다', async () => {
  let kills = 0;
  for (let seed = FROM; seed < FROM + SEEDS / 2; seed += 1) {
    const dir = await newDir();
    const { int } = randomFrom(seed);
    try {
      await makeVault(dir);
      for (let i = 0; !(await boot(dir, seed, i < 4 ? int(500) : null)); i += 1) kills += 1;
      const state = JSON.parse(readFileSync(join(dir, 'app', 'final.json'), 'utf8')) as RunState;
      expect(await inspect(dir, state), `씨앗 ${seed}`).toEqual([]);
    } finally {
      await clear(dir);
    }
  }
  if (process.env.SHOW) process.stdout.write(`강제로 끈 횟수 ${kills}\n`);
  expect(kills).toBeGreaterThan(0);
}, 90_000);
