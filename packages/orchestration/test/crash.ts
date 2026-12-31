import { createMemoryFolder } from '../dev/memoryFolder';
import { clashes, createOrchestration, type Area, type RunHandle, type RunState, type StepSpec, type Workspaces } from '../src/index';

/** 씨앗이 같으면 늘 같은 수가 나온다 */
export function randomFrom(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { next, int: (n: number) => Math.floor(next() * n), chance: (p: number) => next() < p };
}
type Random = ReturnType<typeof randomFrom>;

const FOLDERS = ['가', '가/나', '다', '다/라'];
const LINES = 6;
const never = () => new Promise<never>(() => {});

function makePlan({ int, chance }: Random): StepSpec[] {
  return Array.from({ length: 8 + int(18) }, (_, i) => {
    const after = Array.from({ length: int(3) }, () => `s${int(i)}`).filter(() => i > 0);
    const writes: Area[] = chance(0.6) ? [{ path: FOLDERS[int(FOLDERS.length)]!, mode: chance(0.2) ? 'whole' : 'edit' }] : [];
    return { id: `s${i}`, kind: 'test', after: [...new Set(after)], writes, evenIfFailed: chance(0.3), once: chance(0.1), reads: chance(0.3) ? [FOLDERS[int(FOLDERS.length)]!] : [] };
  });
}

/** 도중에 몇 번 갑자기 끄고 이어서 한다. 지켜야 할 것이 깨지면 글로 돌려준다 */
export async function crashWorld(random: Random): Promise<string[]> {
  const { int, chance } = random;
  const problems: string[] = [];
  const blank = Array.from({ length: LINES }, () => '-').join('\n');
  const folder = createMemoryFolder(Object.fromEntries(FOLDERS.map((path) => [`${path}/글.md`, blank])));
  const steps = makePlan(random);
  const maxRunning = 1 + int(4);
  let disk: string | null = null;
  let life = 0;
  /** 꺼진 앱이 부른 것은 영영 끝나지 않는다 */
  const pause = async (mine: number, ms = int(4)) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (mine !== life) await never();
  };

  const boot = () => {
    const mine = life;
    const busy = new Map<string, { reads: string[]; writes: Area[] }>();
    const slow = <Args extends unknown[], T>(call: (...args: Args) => Promise<T>) => async (...args: Args): Promise<T> => {
      await pause(mine);
      const result = await call(...args);
      await pause(mine);
      return result;
    };
    const { open, changes, merge, discard, list } = folder.workspaces;
    const workspaces: Workspaces = { open: slow(open), changes: slow(changes), merge: slow(merge), discard: slow(discard), list: slow(list) };
    return createOrchestration({
      workspaces,
      stopGraceMs: 50,
      allowWiden: async () => chance(0.7),
      async save(state) {
        await pause(mine, int(2));
        disk = JSON.stringify(state);
        await pause(mine, int(2));
      },
      async run(order, { signal, widen, rest, spend }) {
        const claim = { reads: order.reads, writes: order.writes };
        for (const [id, other] of busy) if (clashes(claim, other)) problems.push(`${order.stepId}과 ${id}이 함께 돌았다`);
        const early = order.before.filter(({ status }) => ['waiting', 'running', 'merging', 'conflict'].includes(status));
        if (early.length > 0) problems.push(`${order.stepId}이 앞의 것보다 먼저 시작했다`);
        busy.set(order.stepId, claim);
        if (busy.size > maxRunning) problems.push(`한꺼번에 ${busy.size}개가 돌았다`);
        try {
          spend({ calls: 1 });
          await pause(mine);
          if (chance(0.2)) {
            busy.delete(order.stepId);
            const allowed = await widen([{ path: FOLDERS[int(FOLDERS.length)]!, mode: chance(0.5) ? 'whole' : 'edit' }]);
            if (!allowed.ok && allowed.reason === 'read_only' && order.workspaceId !== null) problems.push('고치는 일의 자리 넓히기를 읽기 일처럼 거절했다');
          }
          if (chance(0.15)) {
            busy.delete(order.stepId);
            await rest(() => pause(mine));
          }
          if (chance(0.1)) throw new Error('일부러 실패');
          if (order.workspaceId !== null) {
            const space = folder.in(order.workspaceId);
            const path = `${order.writes[0]!.path}/글.md`;
            const lines = space.read(path)!.split('\n');
            lines[int(LINES)] = order.stepId;
            space.write(path, lines.join('\n'));
          }
          if (!signal.aborted) await pause(mine);
          return { from: order.stepId };
        } finally {
          busy.delete(order.stepId);
        }
      },
    });
  };

  const finish = async (run: RunHandle): Promise<RunState | null> => {
    if (chance(0.3)) setTimeout(() => run.cancelStep(steps[int(steps.length)]!.id), int(20));
    const crash = life < 3 && chance(0.7);
    const dead = new Promise<null>((resolve) => {
      if (crash) setTimeout(() => ((life += 1), resolve(null)), int(chance(0.4) ? 60 : 500));
    });
    const late = new Promise<'late'>((resolve) => setTimeout(() => resolve('late'), 40_000));
    const result = await Promise.race([run.done, dead, late]);
    if (result === 'late') throw new Error(`끝나지 않는다: ${JSON.stringify(run.state().steps.map(({ id, status, waitingFor }) => [id, status, waitingFor]))}`);
    return result;
  };

  let state = await finish(boot().start({ steps, maxRunning }, { id: 'run' }));
  while (!state) state = await finish(disk === null ? boot().start({ steps, maxRunning }, { id: 'run' }) : boot().resume(JSON.parse(disk) as RunState));

  // 끝난 뒤에 지켜져 있어야 하는 것
  if (folder.spaces().length > 0) problems.push(`작업 공간이 남았다: ${folder.spaces().join(', ')}`);
  const byId = new Map(state.steps.map((step) => [step.id, step]));
  for (const spec of steps) {
    const { status, changed } = byId.get(spec.id)!;
    const merged = folder.merges.get(spec.id) ?? 0;
    const before = (spec.after ?? []).map((id) => byId.get(id)!.status);
    if (!['done', 'failed', 'blocked', 'cancelled'].includes(status)) problems.push(`${spec.id}이 끝나지 않았다: ${status}`);
    if (merged !== (status === 'done' && spec.writes!.length > 0 ? 1 : 0)) problems.push(`${spec.id}(${status})을 ${merged}번 합쳤다`);
    if (byId.get(spec.id)!.failure?.code === 'failed' && byId.get(spec.id)!.failure!.message !== '일부러 실패') problems.push(`${spec.id}이 뜻밖에 실패했다: ${byId.get(spec.id)!.failure!.message}`);
    if (status !== 'done' && changed.length > 0) problems.push(`${spec.id}은 안 됐는데 바뀐 것이 있다`);
    if (status === 'done' && !spec.evenIfFailed && before.some((one) => one !== 'done')) problems.push(`${spec.id}이 안 된 일 뒤에 했다`);
  }
  if ((state.status === 'done') !== state.steps.every(({ status }) => status === 'done')) problems.push(`전체 상태가 틀렸다: ${state.status}`);
  const names = new Set(state.steps.filter(({ status }) => status === 'done').map(({ id }) => id));
  for (const [path, text] of Object.entries(folder.files())) for (const line of text.split('\n')) if (line !== '-' && !names.has(line)) problems.push(`안 된 일 ${line}이 ${path}에 남았다`);
  return problems;
}
