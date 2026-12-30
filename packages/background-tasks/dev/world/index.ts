import { baseTables, joinMigrations, openLocalStore, pieceTables, recordTables } from 'local-store/node';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBackgroundTasks, type BackgroundTasks, type BackgroundTasksOptions, type TaskKind } from '../../src/index';
import { cuttableStore, diskStore, JOB_TABLES } from './diskStore';
import { KINDS } from './kinds';
import { openPool, poolPlace, testSandbox } from './places';
import { openFakeSite } from './site';

export interface WorldOptions extends Partial<BackgroundTasksOptions> {
  /** 준비된 종류에 더할 것 */
  kinds?: TaskKind[];
  /** 코드를 격리할 곳을 둔다. 기본값은 없음이고, 지금의 앱과 같다 */
  sandbox?: boolean;
  answerMs?: number;
}

/** 앱을 흉내 낸 작은 세계. 웹 서버, 일꾼 프로세스, SQLite는 모두 진짜다 */
export async function openWorld({ kinds = [], sandbox = false, answerMs, ...options }: WorldOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'background-tasks-'));
  const site = await openFakeSite(answerMs);
  const pool = openPool(2);
  const disk = await openLocalStore({ dbPath: join(dir, 'store.db'), backupDir: join(dir, 'backups'), records: JOB_TABLES, migrations: { v001_jobs: joinMigrations(baseTables, pieceTables, recordTables(JOB_TABLES)) } });
  const base = options.store ?? diskStore(disk);
  let store = cuttableStore(base);

  /** 앱 하나. boot하기 전에 듣는 쪽을 붙일 수 있다 */
  const build = (withKinds: TaskKind[]) => {
    const tasks = createBackgroundTasks({
      resources: { network: 8, cpu: 2, model: 2 },
      places: { worker: poolPlace(pool), ...(sandbox && { sandbox: testSandbox }) },
      stopGraceMs: 500,
      ...options,
      store,
    });
    for (const kind of withKinds) tasks.register(kind);
    return tasks;
  };
  const world = {
    dir,
    site,
    pool,
    store: base,
    tasks: build([...KINDS, ...kinds]),
    file(name: string, text = '') {
      const path = join(dir, name);
      writeFileSync(path, text);
      return path;
    },
    /** 앱을 껐다 켠다. crash면 적을 틈도 없이 꺼진다 */
    async relaunch(how: 'crash' | 'close', { without = [], before }: { without?: string[]; before?: (tasks: BackgroundTasks) => void } = {}) {
      const last = world.tasks;
      if (how === 'crash') store.cut();
      await last.close();
      store = cuttableStore(base);
      world.tasks = build([...KINDS, ...kinds].filter(({ name }) => !without.includes(name)));
      before?.(world.tasks);
      return world.tasks.open();
    },
    async close() {
      await world.tasks.close();
      await Promise.all([pool.stop(), site.close()]);
      await disk.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
  await world.tasks.open();
  return world;
}
export type World = Awaited<ReturnType<typeof openWorld>>;
