import { createBirpc } from 'birpc';
import * as Comlink from 'comlink';
import nodeEndpoint from 'comlink/dist/esm/node-adapter.mjs';
import electronPath from 'electron';
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import pidtree from 'pidtree';
import pidusage from 'pidusage';
import { x } from 'tinyexec';
import { Tinypool } from 'tinypool';
import treeKill from 'tree-kill';
import { createThreadPool, findCommand, inspectTree, killTree, runCommand } from '../src/node';
import { alive, failure, show, until, type Scenario, type Tools } from './scenarioKit';

// 패키지마다 맡은 기능을 실제로 돌려 본다. 스토리북의 패키지 쪽과 test/packages.test.ts가 함께 쓴다.

type PackageCheck = Scenario & { package: string };
const fixture = (name: string) => join(import.meta.dirname, 'fixtures', name);
const node = process.execPath;
const windows = process.platform === 'win32';

/** 다른 프로그램을 띄우는 프로그램을 켜고 [자신, 딸린 것]의 pid를 준다 */
async function startTree(track: Tools['track']): Promise<[number, number]> {
  const parent = spawn(node, [fixture('tree.mjs')], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, detached: !windows });
  const line = await new Promise<string>((resolve) => parent.stdout.once('data', (chunk) => resolve(String(chunk))));
  return (JSON.parse(line) as number[]).map(track) as [number, number];
}
const left = (pids: number[]) => `남은 것 ${pids.filter(alive).length}개`;
const exitOf = (child: ChildProcess) => new Promise<number | null>((resolve) => child.once('exit', resolve));

async function probeElectron<T>(name: string): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'process-host-electron-'));
  try {
    const { ELECTRON_RUN_AS_NODE: _drop, ...env } = process.env;
    const child = spawn(electronPath as unknown as string, [fixture('electronProbe.mjs'), name, dir], { env, stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => child.kill(), 12_000);
    await exitOf(child);
    clearTimeout(timer);
    const outcome = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as { result: T; error?: string };
    if (outcome.error) throw new Error(outcome.error);
    return outcome.result;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

export const PACKAGE_CHECKS: PackageCheck[] = [
  // ───────── execa
  {
    id: 'execa-find',
    package: 'execa',
    role: 'execa',
    title: '이 컴퓨터에 깔린 CLI를 찾아 실행한다',
    why: '사용자마다 깔린 프로그램이 다릅니다. 없는 것은 없다고 알려야 합니다.',
    setup: 'claude, codex, gemini, python, git, npm을 찾고, 있으면 버전을 물어봅니다.',
    code: "const file = await findCommand('claude');\nif (file) await runCommand('claude', { args: ['--version'] });",
    async run({ check }) {
      const names = ['claude', 'codex', 'gemini', 'python', 'git', 'npm'];
      const found = await Promise.all(
        names.map(async (name) => {
          if (!(await findCommand(name))) return `${name}: 없음`;
          const version = await runCommand(name, { args: ['--version'], timeoutMs: 8_000 }).then((c) => c.result).then((r) => r.output[0]?.text ?? '', show);
          return `${name}: ${version}`;
        }),
      );
      check('깔린 것은 버전이 나오고, 없는 것은 없다고 나온다', /npm: \d+\./.test(found.join('\n')), found.join('\n'));
    },
  },
  {
    id: 'execa-missing',
    package: 'execa',
    role: 'execa',
    title: '없는 프로그램을 실행한다',
    why: 'Python이 없는 컴퓨터에서 "실패"라고만 하면 사용자는 무엇을 해야 할지 모릅니다.',
    setup: '존재하지 않는 프로그램을 실행합니다.',
    code: "await runCommand('없는-프로그램'); // not_found",
    async run({ check }) {
      const error = await failure(runCommand('ddstudio-no-such-program'));
      check('다른 실패와 구분되는 not_found로 알려 준다', error?.code === 'not_found', show(error));
    },
  },
  {
    id: 'execa-args',
    package: 'execa',
    role: 'execa',
    title: '한글과 특수 문자를 그대로 넘긴다',
    why: '파일 이름에 든 & 하나가 다른 명령으로 실행되면 사고가 납니다.',
    setup: '한글, 따옴표, &, %가 든 글자를 넘기고 받은 그대로 돌려받습니다.',
    code: "await runCommand('node', { args: ['-e', code, '보고서 \"최종\" & %PATH%.pdf'] });",
    async run({ check }) {
      const text = '보고서 "최종" & echo 뚫림 %PATH%.pdf';
      const { output } = await (await runCommand('node', { args: ['-e', 'console.log(process.argv[1])', text] })).result;
      check('한 글자도 바뀌지 않고, 명령으로 실행되지도 않는다', output.length === 1 && output[0]!.text === text, output.map((l) => l.text).join('\n'));
    },
  },
  {
    id: 'execa-live',
    package: 'execa',
    role: 'execa',
    title: '끝나기 전에 출력을 한 줄씩 받는다',
    why: '긴 작업은 진행 상황이 바로 보여야 합니다.',
    setup: '0.2초마다 한 줄씩 세 줄을 찍는 프로그램입니다.',
    code: "await runCommand('node', { args, onOutput: (line) => show(line.text) });",
    async run({ check }) {
      const seen: number[] = [];
      const started = Date.now();
      const code = 'let i=0;const t=setInterval(()=>{console.log(++i+"번째 문서");if(i===3)clearInterval(t)},200)';
      const { exitCode } = await (await runCommand('node', { args: ['-e', code], onOutput: () => seen.push(Date.now() - started) })).result;
      check('세 줄이 시간 차를 두고 도착한다', seen.length === 3 && seen[2]! - seen[0]! > 250, seen.map((ms) => `${ms}ms`).join(', '));
      check('종료 코드 0으로 끝난다', exitCode === 0, exitCode);
    },
  },
  {
    id: 'execa-talk',
    package: 'execa',
    role: 'execa',
    title: '켜 둔 채로 대화한다',
    why: 'ACP CLI는 한 번 켜 놓고 입력과 출력으로 계속 대화합니다.',
    setup: '한 줄에 JSON 하나씩 받고 답하는 가짜 CLI와 두 번 주고받습니다.',
    code: "const cli = await runCommand('claude-acp');\ncli.stdin.write(JSON.stringify(message) + '\\n');\nfor await (const line of createInterface({ input: cli.stdout })) …",
    async run({ check }) {
      const cli = await runCommand('node', { args: [fixture('talker.mjs')] });
      const lines = createInterface({ input: cli.stdout })[Symbol.asyncIterator]();
      const ask = async (id: number, params: string) => {
        cli.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'prompt', params })}\n`);
        return JSON.parse((await lines.next()).value as string) as { id: number; result: string };
      };
      const answers = [await ask(1, '안녕'), await ask(2, '한 번 더')];
      check('같은 프로그램이 두 번 다 답한다', answers.map((a) => a.result).join() === 'prompt: 안녕,prompt: 한 번 더' && alive(cli.pid), answers.map((a) => `${a.id}번 ${a.result}`).join('\n'));
      cli.stdin.end();
      check('입력을 닫으면 스스로 끝난다', (await cli.result).exitCode === 0, '종료 코드 0');
    },
  },
  {
    id: 'execa-cancel',
    package: 'execa',
    role: 'execa',
    title: '취소하면 딸린 프로그램까지 끝난다',
    why: '에이전트를 멈췄는데 에이전트가 띄운 서버가 남으면 안 됩니다.',
    setup: '다른 프로그램을 띄우는 프로그램을 실행하고 취소합니다.',
    code: "const command = await runCommand('claude', { signal });\nabort.abort(); // killTree로 딸린 것까지 정리",
    async run({ check, track }) {
      const abort = new AbortController();
      let pids: number[] = [];
      const command = await runCommand('node', { args: [fixture('tree.mjs')], signal: abort.signal, onOutput: ({ text }) => (pids = (JSON.parse(text) as number[]).map(track)) });
      await until(() => pids.length === 2);
      abort.abort();
      const error = await failure(command.result);
      check('취소됨으로 끝난다', error?.code === 'cancelled', show(error));
      check('두 프로그램이 모두 끝났다', pids.length === 2 && (await until(() => !pids.some(alive))), left(pids));
    },
  },
  // ───────── tinyexec
  {
    id: 'tinyexec-run',
    package: 'tinyexec',
    role: 'tinyexec',
    title: '간단한 명령을 실행한다',
    why: '버전 확인처럼 한 번 돌리고 끝나는 명령에 맞습니다.',
    setup: 'npm --version을 실행합니다.',
    code: "const { stdout, exitCode } = await x('npm', ['--version']);",
    async run({ check }) {
      const { stdout, exitCode } = await x('npm', ['--version']);
      check('버전과 종료 코드를 받는다', exitCode === 0 && /^\d+\./.test(stdout), `${stdout.trim()} (종료 코드 ${exitCode})`);
    },
  },
  {
    id: 'tinyexec-lines',
    package: 'tinyexec',
    role: 'tinyexec',
    title: '출력을 한 줄씩 읽는다',
    why: '긴 출력을 한꺼번에 기다리지 않아도 됩니다.',
    setup: '세 줄을 찍는 프로그램을 반복문으로 읽습니다.',
    code: "for await (const line of x('node', args)) …",
    async run({ check }) {
      const lines: string[] = [];
      for await (const line of x('node', ['-e', 'console.log("하나\\n둘\\n셋")'])) lines.push(line);
      check('세 줄을 차례로 받는다', lines.join() === '하나,둘,셋', lines.join(' → '));
    },
  },
  // ───────── child_process
  {
    id: 'child-process-run',
    package: 'child-process',
    role: 'node:child_process',
    title: '프로그램을 띄우고 종료 코드를 받는다',
    why: '다른 모든 패키지가 이 기능 위에서 돕니다.',
    setup: '종료 코드 3으로 끝나는 프로그램을 띄웁니다.',
    code: "spawn('node', args).once('exit', (code) => …)",
    async run({ check }) {
      const code = await exitOf(spawn(node, ['-e', 'process.exit(3)'], { stdio: 'ignore', windowsHide: true }));
      check('종료 코드를 그대로 받는다', code === 3, code);
    },
  },
  {
    id: 'child-process-cmd',
    package: 'child-process',
    role: 'node:child_process',
    title: 'npm으로 깐 CLI를 바로 실행해 본다',
    why: 'Windows에서 npm으로 깐 CLI는 대부분 .cmd 파일입니다. execa를 쓰는 가장 큰 이유입니다.',
    setup: '같은 npm을 child_process와 execa로 각각 실행합니다. Windows에서만 차이가 납니다.',
    code: "spawn('npm.cmd', ['--version']); // Windows에서 EINVAL",
    async run({ check }) {
      const raw = await new Promise<string>((resolve) => {
        try {
          const child = spawn(windows ? 'npm.cmd' : 'npm', ['--version'], { stdio: 'ignore', windowsHide: true });
          child.once('error', (e: NodeJS.ErrnoException) => resolve(e.code ?? e.message));
          child.once('exit', (code) => resolve(`종료 코드 ${code}`));
        } catch (e) {
          resolve((e as NodeJS.ErrnoException).code ?? String(e));
        }
      });
      check(windows ? 'child_process만으로는 거부된다' : 'macOS·Linux에서는 그대로 실행된다', raw === (windows ? 'EINVAL' : '종료 코드 0'), raw);
      const { exitCode, output } = await (await runCommand('npm', { args: ['--version'] })).result;
      check('execa를 쓰는 runCommand로는 실행된다', exitCode === 0, output[0]?.text);
    },
  },
  // ───────── utilityProcess
  {
    id: 'utility-separate',
    package: 'utility-process',
    role: 'utilityProcess',
    title: '앱과 다른 프로세스에서 우리 코드를 돌린다',
    why: '크롤러가 바빠도 앱 화면은 멈추지 않아야 합니다.',
    setup: '창 없는 실제 Electron을 켜고, 그 안에서 작업자를 띄워 인사합니다.',
    code: "const child = utilityProcess.fork('worker.mjs');\nchild.postMessage('안녕');",
    async run({ check }) {
      const r = await probeElectron<{ text: string; childPid: number; appPid: number }>('separate');
      check('메시지를 주고받는다', r.text === '안녕', r.text);
      check('프로세스가 서로 다르다', r.childPid !== r.appPid, `앱 pid ${r.appPid}, 작업자 pid ${r.childPid}`);
    },
  },
  {
    id: 'utility-crash',
    package: 'utility-process',
    role: 'utilityProcess',
    title: '작업자가 죽어도 앱은 산다',
    why: '이 기능을 쓰는 이유입니다.',
    setup: '실제 Electron에서 작업자가 에러로 죽게 합니다.',
    code: "child.once('exit', (code) => …); // 앱은 그대로",
    async run({ check }) {
      const r = await probeElectron<{ code: number; output: string; appAlive: boolean }>('crash');
      check('앱은 계속 돌며 종료 코드를 받는다', r.appAlive && r.code !== 0, `종료 코드 ${r.code}`);
      check('죽은 이유를 읽을 수 있다', r.output.includes('페이지를 읽다가 실패했습니다'), r.output.trim().split('\n').find((l) => l.includes('Error')) ?? '출력 없음');
    },
  },
  // ───────── worker_threads
  {
    id: 'threads-free',
    package: 'worker-threads',
    role: 'node:worker_threads',
    title: '계산하는 동안 앱이 멈추지 않는다',
    why: '무거운 계산을 앱에서 바로 하면 그동안 클릭도 먹지 않습니다.',
    setup: '0.5초 막는 계산을 앱에서 바로 할 때와 스레드에서 할 때, 앱이 가장 오래 멈춘 시간을 잽니다.',
    code: "new Worker('compute.mjs', { workerData });",
    async run({ check }) {
      const longestPause = async (work: () => unknown) => {
        let last = performance.now();
        let longest = 0;
        const timer = setInterval(() => {
          longest = Math.max(longest, performance.now() - last);
          last = performance.now();
        }, 5);
        await sleep(20);
        await work();
        await sleep(20);
        clearInterval(timer);
        return Math.round(longest);
      };
      const direct = await longestPause(() => {
        const end = Date.now() + 500;
        while (Date.now() < end);
      });
      const threaded = await longestPause(
        () => new Promise((resolve) => new Worker('const end = Date.now() + 500; while (Date.now() < end);', { eval: true }).once('exit', resolve)),
      );
      check('스레드에서 하면 앱이 거의 멈추지 않는다', direct >= 450 && threaded < direct / 2, `바로 하면 ${direct}ms, 스레드에서 하면 ${threaded}ms 멈춤`);
    },
  },
  {
    id: 'threads-shared-fate',
    package: 'worker-threads',
    role: 'node:worker_threads',
    title: '프로세스가 죽으면 함께 죽는다',
    why: '믿을 수 없는 일을 스레드에 맡기면 안 되는 이유입니다.',
    setup: '앱을 대신하는 프로세스 안에서 스레드가 프로세스를 죽입니다.',
    code: '// 스레드는 앱과 pid가 같다',
    async run({ check }) {
      const inThread = "setTimeout(() => process.kill(process.pid, 'SIGKILL'), 50)";
      const app = spawn(node, ['-e', `new (require('node:worker_threads').Worker)(${JSON.stringify(inThread)}, { eval: true }); setTimeout(() => process.exit(0), 5000)`], { stdio: 'ignore', windowsHide: true });
      const started = Date.now();
      await exitOf(app);
      const took = Date.now() - started;
      check('앱까지 바로 꺼진다', took < 4_000, `${took}ms 만에 앱이 꺼짐 (정상이라면 5초 넘게 켜져 있음)`);
    },
  },
  // ───────── piscina
  {
    id: 'piscina-share',
    package: 'piscina',
    role: 'piscina',
    title: '계산 8개를 스레드 3개에 나눈다',
    why: '문서 여러 개를 비교하거나 색인할 때 CPU를 골고루 씁니다.',
    setup: '0.15초짜리 계산 8개를 한꺼번에 맡깁니다.',
    code: "const pool = createThreadPool({ modulePath, size: 3 });\nawait pool.run('where', { ms: 150 });",
    async run({ check }) {
      const pool = createThreadPool({ modulePath: fixture('compute.mjs'), size: 3 });
      try {
        const results = await Promise.all(Array.from({ length: 8 }, () => pool.run<{ pid: number; threadId: number }>('where', { ms: 150 })));
        const threads = new Set(results.map((r) => r.threadId));
        check('스레드를 3개까지만 쓴다', threads.size > 1 && threads.size <= 3, `맡은 스레드: ${results.map((r) => r.threadId).join(', ')}`);
        check('모두 앱과 같은 프로세스다', results.every((r) => r.pid === process.pid), `pid ${process.pid}`);
      } finally {
        await pool.stop();
      }
    },
  },
  {
    id: 'piscina-stop',
    package: 'piscina',
    role: 'piscina',
    title: '끝나지 않는 계산을 멈춘다',
    why: '무한 반복에 빠진 계산은 취소 부탁을 들을 수 없습니다.',
    setup: '무한 반복에 0.3초 제한을 주고, 다른 무한 반복은 직접 취소합니다.',
    code: "await pool.run('forever', null, { timeoutMs: 300 });",
    async run({ check }) {
      const pool = createThreadPool({ modulePath: fixture('compute.mjs'), size: 1 });
      try {
        const late = await failure(pool.run('forever', null, { timeoutMs: 300 }));
        check('시간이 넘으면 끊는다', late?.code === 'timeout', show(late));
        const abort = new AbortController();
        const running = failure(pool.run('forever', null, { signal: abort.signal }));
        await sleep(150);
        abort.abort();
        const stopped = await running;
        check('취소하면 끊는다', stopped?.code === 'cancelled', show(stopped));
        check('그 뒤에도 새 계산을 받는다', (await pool.run<{ pid: number }>('where')).pid === process.pid, '정상');
      } finally {
        await pool.stop();
      }
    },
  },
  {
    id: 'piscina-limits',
    package: 'piscina',
    role: 'piscina',
    title: '메모리와 줄 길이를 제한한다',
    why: '큰 파일 하나가 앱의 메모리를 다 쓰면 안 됩니다.',
    setup: '스레드의 메모리를 32MB로, 기다리는 일을 1개로 묶습니다.',
    code: 'createThreadPool({ modulePath, size: 1, maxQueue: 1, memoryLimitMb: 32 });',
    async run({ check }) {
      const pool = createThreadPool({ modulePath: fixture('compute.mjs'), size: 1, maxQueue: 1, memoryLimitMb: 32 });
      try {
        const memory = await failure(pool.run('memory'));
        check('메모리를 넘긴 계산만 실패하고 앱은 산다', memory?.code === 'remote_error', show(memory));
        const results = await Promise.all(Array.from({ length: 3 }, () => failure(pool.run('where', { ms: 100 }))));
        const refused = results.filter((e) => e?.code === 'queue_full').length;
        check('줄이 차면 거절한다', refused === 1 && results.filter((e) => !e).length === 2, `완료 ${results.filter((e) => !e).length}개, 거절 ${refused}개`);
      } finally {
        await pool.stop();
      }
    },
  },
  // ───────── tinypool
  {
    id: 'tinypool-runtime',
    package: 'tinypool',
    role: 'tinypool',
    title: '스레드와 프로세스 중에 고른다',
    why: 'piscina에는 없는 기능입니다. process-host는 이 자리를 createProcessPool로 채웁니다.',
    setup: '같은 계산을 스레드로 한 번, 프로세스로 한 번 돌립니다.',
    code: "new Tinypool({ filename, runtime: 'child_process' });",
    async run({ check }) {
      const pidWith = async (runtime: 'worker_threads' | 'child_process') => {
        const pool = new Tinypool({ filename: `file://${fixture('compute.mjs').replaceAll('\\', '/').replace(/^(?!\/)/, '/')}`, runtime, minThreads: 1, maxThreads: 1 });
        try {
          return ((await pool.run({ ms: 0 })) as { pid: number }).pid;
        } finally {
          await pool.destroy();
        }
      };
      const thread = await pidWith('worker_threads');
      const child = await pidWith('child_process');
      check('스레드는 앱과 pid가 같다', thread === process.pid, `${thread}`);
      check('프로세스는 앱과 pid가 다르다', child !== process.pid, `앱 ${process.pid}, 작업자 ${child}`);
    },
  },
  // ───────── taskkill
  {
    id: 'taskkill-tree',
    package: 'taskkill',
    role: 'taskkill · process group',
    title: '딸린 프로그램까지 끝낸다',
    why: '부모만 끝내면 자식이 주인 없이 남을 수 있습니다.',
    setup: '다른 프로그램을 띄운 프로그램을 killTree로 끝냅니다.',
    code: 'killTree(pid);',
    async run({ check, track }) {
      const pids = await startTree(track);
      killTree(pids[0]);
      check('둘 다 끝났다', await until(() => !pids.some(alive)), left(pids));
    },
  },
  // ───────── tree-kill
  {
    id: 'tree-kill-tree',
    package: 'tree-kill',
    role: 'tree-kill',
    title: '딸린 프로그램까지 끝낸다',
    why: 'killTree와 결과가 같은지 비교합니다.',
    setup: '위와 같은 프로그램을 tree-kill로 끝냅니다.',
    code: "treeKill(pid, 'SIGKILL', done);",
    async run({ check, track }) {
      const pids = await startTree(track);
      const error = await new Promise<Error | undefined>((resolve) => treeKill(pids[0], 'SIGKILL', resolve));
      check('둘 다 끝났다', !error && (await until(() => !pids.some(alive))), error?.message ?? left(pids));
    },
  },
  // ───────── pidtree
  {
    id: 'pidtree-list',
    package: 'pidtree',
    role: 'pidtree',
    title: '누가 무엇을 띄웠는지 본다',
    why: '에이전트 CLI가 직접 띄운 프로그램은 우리가 모릅니다. 이걸로 찾습니다.',
    setup: '프로그램이 띄운 다른 프로그램을 pid로 찾습니다.',
    code: 'await pidtree(pid, { root: true, advanced: true });',
    async run({ check, track }) {
      const [parent, child] = await startTree(track);
      const tree = await pidtree(parent, { root: true, advanced: true });
      const found = tree.find((p) => p.pid === child);
      check('딸린 프로그램과 그 부모를 찾는다', found?.ppid === parent, tree.map((p) => `${p.pid} (부모 ${p.ppid})`).join('\n'));
      killTree(parent);
    },
  },
  // ───────── pidusage
  {
    id: 'pidusage-compare',
    package: 'pidusage',
    role: 'pidusage',
    title: '바쁜 프로그램과 쉬는 프로그램을 구분한다',
    why: '컴퓨터가 느려질 때 어느 에이전트 때문인지 알려 줄 수 있습니다.',
    setup: '메모리 150MB를 쥐고 계속 계산하는 프로그램과, 가만히 있는 프로그램을 비교합니다.',
    code: 'const { cpu, memory } = await pidusage(pid);',
    async run({ check, track }) {
      const start = (code: string) => track(spawn(node, ['-e', code], { stdio: 'ignore', windowsHide: true }).pid!);
      const busy = start('const kept = Buffer.alloc(150e6, 1); for (;;) kept[0]++;');
      const idle = start('setInterval(() => {}, 1000)');
      await sleep(400);
      await pidusage([busy, idle]);
      await sleep(500);
      const usage = await pidusage([busy, idle]);
      const [b, i] = [usage[busy]!, usage[idle]!];
      const mb = (bytes: number) => `${Math.round(bytes / 1e6)}MB`;
      check('바쁜 쪽의 CPU가 훨씬 높다', b.cpu > 40 && b.cpu > i.cpu + 30, `바쁨 ${b.cpu.toFixed(0)}%, 쉼 ${i.cpu.toFixed(0)}%`);
      check('메모리도 100MB 넘게 차이 난다', b.memory - i.memory > 100e6, `바쁨 ${mb(b.memory)}, 쉼 ${mb(i.memory)}`);
    },
  },
  {
    id: 'pidusage-tree',
    package: 'pidusage',
    role: 'pidusage',
    title: '에이전트에 딸린 것까지 한 표로 본다',
    why: 'pidtree와 합쳐 process-host의 inspectTree로 만들었습니다.',
    setup: '프로그램 하나와 딸린 프로그램의 사용량을 함께 봅니다. 끝낸 뒤에도 불러 봅니다.',
    code: 'const usages = await inspectTree(pid);',
    async run({ check, track }) {
      const pids = await startTree(track);
      const tree = await inspectTree(pids[0]);
      check('두 프로그램의 사용량이 나온다', pids.every((pid) => tree.some((p) => p.pid === pid && p.memoryBytes > 0)), tree.map((p) => `pid ${p.pid}: ${Math.round(p.memoryBytes / 1e6)}MB`).join('\n'));
      killTree(pids[0]);
      await until(() => !pids.some(alive));
      check('이미 끝난 프로세스면 빈 목록이다', (await inspectTree(pids[0])).length === 0, '0개');
    },
  },
  // ───────── vscode-jsonrpc
  {
    id: 'jsonrpc-call',
    package: 'vscode-jsonrpc',
    role: 'vscode-jsonrpc',
    title: '요청, 답, 에러를 주고받는다',
    why: '일이 실패했을 때 이유까지 돌아와야 합니다.',
    setup: '작업자에게 값을 보내고, 일부러 에러도 내게 합니다.',
    code: "await host.request('echo', { 제목: '보고서' });",
    async run({ check, host }) {
      const h = host();
      await h.start();
      const back = await h.request<{ 제목: string }>('echo', { 제목: '보고서' });
      check('보낸 값이 그대로 돌아온다', back.제목 === '보고서', JSON.stringify(back));
      const error = await failure(h.request('fail'));
      check('작업자가 낸 에러의 문구가 온다', error?.message === '일부러 낸 에러', show(error));
    },
  },
  {
    id: 'jsonrpc-cancel',
    package: 'vscode-jsonrpc',
    role: 'vscode-jsonrpc',
    title: '취소가 상대에게 전달되고, 대화가 기록된다',
    why: '문제가 생겼을 때 무슨 말이 오갔는지 볼 수 있어야 합니다.',
    setup: '1분짜리 일을 취소하고, 주고받은 메시지를 모두 기록합니다.',
    code: "createProcessHost({ launch, onTrace });\nhost.request('slow', params, { signal });",
    async run({ check, host }) {
      const trace: string[] = [];
      const told: string[] = [];
      const h = host({ onTrace: ({ message }) => trace.push(message) });
      h.onNotification((method) => told.push(method));
      await h.start();
      const abort = new AbortController();
      const running = failure(h.request('slow', { ms: 60_000 }, { signal: abort.signal }));
      await sleep(100);
      abort.abort();
      const error = await running;
      await until(() => told.length > 0);
      check('작업자가 취소를 알아차린다', error?.code === 'cancelled' && told.includes('slow/cancelled'), `작업자가 보낸 알림: ${told.join(', ') || '없음'}`);
      const lines = trace.filter((line) => line.includes('slow') || line.includes('cancel'));
      check('보낸 말과 받은 말이 기록된다', lines.some((l) => l.startsWith('Sending')) && lines.some((l) => l.startsWith('Received')), lines.join('\n'));
    },
  },
  // ───────── birpc
  {
    id: 'birpc-both',
    package: 'birpc',
    role: 'birpc',
    title: '일하는 도중에 앱에 되묻는다',
    why: '에이전트의 승인 요청과 같은 모양입니다.',
    setup: '작업자가 요약을 시작하기 전에 앱의 함수를 불러 허락을 받습니다.',
    code: "const worker = createBirpc({ askPermission }, channel);\nawait worker.summarize('보고서.pdf');",
    async run({ check }) {
      const child = fork(fixture('birpcChild.mjs'), { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [] });
      try {
        const asked: string[] = [];
        const worker = createBirpc<{ summarize(name: string): Promise<string> }, { askPermission(question: string): boolean }>(
          { askPermission: (question) => (asked.push(question), true) },
          { post: (data) => child.send(data), on: (receive) => child.on('message', receive) },
        );
        const result = await worker.summarize('보고서.pdf');
        check('작업자가 앱의 함수를 부른다', asked.length === 1, asked.join());
        check('허락을 받고 끝낸다', result === '보고서.pdf 요약 완료', result);
      } finally {
        child.kill();
      }
    },
  },
  // ───────── comlink
  {
    id: 'comlink-object',
    package: 'comlink',
    role: 'comlink',
    title: '스레드 안의 객체를 내 것처럼 쓴다',
    why: '메시지를 직접 만들지 않아도 됩니다.',
    setup: '스레드의 함수를 두 번 부르고, 진행 상황을 받을 함수도 넘깁니다.',
    code: 'const worker = Comlink.wrap(endpoint);\nawait worker.count(3, Comlink.proxy(onStep));',
    async run({ check }) {
      const thread = new Worker(fixture('comlinkWorker.mjs'));
      try {
        const worker = Comlink.wrap<{ add(value: number): number; count(steps: number, onStep: (step: number) => void): Promise<string> }>(nodeEndpoint(thread));
        await worker.add(2);
        const total = await worker.add(3);
        check('스레드가 값을 기억한다', total === 5, `2 + 3 = ${total}`);
        const steps: number[] = [];
        await worker.count(3, Comlink.proxy((step: number) => void steps.push(step)));
        check('넘겨준 함수를 스레드가 부른다', steps.join() === '1,2,3', steps.join(' → '));
      } finally {
        await thread.terminate();
      }
    },
  },
  // ───────── MessageChannelMain
  {
    id: 'channel-direct',
    package: 'message-channel',
    role: 'MessageChannelMain',
    title: '두 작업자가 앱을 거치지 않고 대화한다',
    why: '에이전트와 크롤러가 큰 자료를 주고받아도 앱이 느려지지 않습니다.',
    setup: '실제 Electron에서 작업자 두 개를 띄우고 통로의 양끝을 하나씩 나눠 줍니다.',
    code: "const { port1, port2 } = new MessageChannelMain();\nagent.postMessage('port', [port1]);\ncrawler.postMessage('port', [port2]);",
    async run({ check }) {
      const r = await probeElectron<{ text: string; askerPid: number; helperPid: number }>('direct');
      check('부탁과 답이 오간다', r.text === '에이전트가 부탁 → 크롤러가 받음', r.text);
      check('서로 다른 프로세스다', r.askerPid !== r.helperPid, `에이전트 pid ${r.askerPid}, 크롤러 pid ${r.helperPid}`);
    },
  },
];

