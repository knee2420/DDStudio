import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { ProcessState } from '../src/index';
import { alive, failure, show, until, type Scenario } from './scenarioKit';

// 스토리북의 "사고 대응 시험"과 test/scenarios.test.ts가 이 목록을 함께 쓴다.

export const SCENARIOS: Scenario[] = [
  {
    id: 'many-requests',
    role: '주고받기',
    title: '요청 1,000개를 한꺼번에 보낸다',
    why: '여러 문서를 동시에 색인하면 답이 뒤섞여 돌아올 수 있습니다.',
    setup: '프로세스 1개에 번호가 다른 요청 1,000개를 동시에 보냅니다.',
    async run({ check, host }) {
      const h = host();
      await h.start();
      const results = await Promise.all(Array.from({ length: 1_000 }, (_, i) => h.request<number>('echo', i)));
      const wrong = results.filter((value, i) => value !== i).length;
      check('모든 요청이 자기 답을 받는다', wrong === 0, `${results.length}개 중 잘못된 답 ${wrong}개`);
    },
  },
  {
    id: 'large-message',
    role: '주고받기',
    title: '큰 자료를 주고받는다',
    why: '긴 문서의 본문을 통째로 넘기는 일이 있습니다.',
    setup: '한글 200만 자(약 6MB)를 보내고 그대로 돌려받습니다.',
    async run({ check, host }) {
      const h = host();
      await h.start();
      const text = '가'.repeat(2_000_000);
      const back = await h.request<string>('echo', text);
      check('한 글자도 바뀌지 않는다', back === text, `${back.length.toLocaleString()}자, ${back === text ? '같음' : '다름'}`);
    },
  },
  {
    id: 'progress',
    role: '주고받기',
    title: '두 일의 진행률이 섞이지 않는다',
    why: '화면의 진행 막대가 다른 작업의 숫자를 보여 주면 안 됩니다.',
    setup: '3단계짜리와 5단계짜리 일을 같은 프로세스에서 동시에 돌립니다.',
    async run({ check, host }) {
      const h = host();
      await h.start();
      const seen: Record<number, unknown[]> = { 3: [], 5: [] };
      await Promise.all([3, 5].map((steps) => h.request('agent', { steps, stepMs: 20 }, { onProgress: (step) => seen[steps]!.push(step) })));
      check('3단계 일은 1~3만 받는다', seen[3]!.join() === '1,2,3', seen[3]!.join(' → '));
      check('5단계 일은 1~5만 받는다', seen[5]!.join() === '1,2,3,4,5', seen[5]!.join(' → '));
    },
  },
  {
    id: 'worker-error',
    role: '주고받기',
    title: '일은 실패했지만 프로세스는 멀쩡하다',
    why: '파일 하나를 못 읽었다고 프로세스를 다시 띄우면 다른 일까지 끊깁니다.',
    setup: '작업자 안에서 에러를 던집니다.',
    async run({ check, host }) {
      const h = host();
      await h.start();
      const pid = h.status().pid;
      const error = await failure(h.request('fail'));
      check('작업자가 낸 에러의 내용이 전달된다', error?.code === 'remote_error' && error.message.includes('일부러 낸 에러'), show(error));
      check('프로세스는 그대로 살아 있다', h.status().pid === pid && h.status().state === 'running', `${h.status().state}, 재시작 ${h.status().restarts}회`);
    },
  },
  {
    id: 'cancel-cooperative',
    role: '취소와 시간 제한',
    title: '취소를 듣는 일을 취소한다',
    why: '사용자가 [멈추기]를 누르는 가장 흔한 경우입니다.',
    setup: '파일을 100번 고치는 일을 시작하고 도중에 취소합니다.',
    async run({ check, host, workFile }) {
      const h = host({ cancelGraceMs: 1_000 });
      await h.start();
      const { path, count } = workFile();
      const abort = new AbortController();
      const running = failure(h.request('agent', { steps: 100, stepMs: 30, file: path }, { signal: abort.signal }));
      await until(() => count() >= 2);
      abort.abort();
      const error = await running;
      const atCancel = count();
      await sleep(300);
      check('취소됨으로 끝난다', error?.code === 'cancelled' && !error.forced, show(error));
      check('취소됨을 받은 뒤에는 파일을 고치지 않는다', count() === atCancel, `취소 때 ${atCancel}번, 0.3초 뒤 ${count()}번`);
      check('프로세스는 다시 띄우지 않는다', h.status().restarts === 0, `재시작 ${h.status().restarts}회`);
    },
  },
  {
    id: 'cancel-stubborn',
    role: '취소와 시간 제한',
    title: '취소를 무시하는 일을 취소한다',
    why: '멈춘 줄 알았는데 에이전트가 뒤에서 계속 파일을 고치면 가장 위험합니다.',
    setup: '취소 신호를 확인하지 않는 일을 취소합니다. 0.4초 안에 안 멈추면 강제로 끝내도록 정했습니다.',
    async run({ check, host, workFile }) {
      const h = host({ cancelGraceMs: 400 });
      await h.start();
      const { path, count } = workFile();
      const abort = new AbortController();
      const running = failure(h.request('agent', { steps: 200, stepMs: 30, file: path, ignoreCancel: true }, { signal: abort.signal }));
      await until(() => count() >= 2);
      abort.abort();
      const error = await running;
      const atCancel = count();
      await sleep(400);
      check('강제로 끝냈다고 알려 준다', error?.code === 'cancelled' && error.forced, show(error));
      check('취소됨을 받은 뒤에는 파일을 고치지 않는다', count() === atCancel, `취소 때 ${atCancel}번, 0.4초 뒤 ${count()}번`);
      const ready = await until(() => h.status().state === 'running');
      check('새 프로세스가 떠서 다음 일을 받는다', ready && (await h.request('echo', '다음')) === '다음', `${h.status().state}, 재시작 ${h.status().restarts}회`);
    },
  },
  {
    id: 'timeout',
    role: '취소와 시간 제한',
    title: '정한 시간을 넘긴다',
    why: '끝나지 않는 일이 자리를 영원히 차지하면 안 됩니다.',
    setup: '영원히 도는 일에 제한 시간 0.3초를 줍니다.',
    async run({ check, host }) {
      const h = host({ cancelGraceMs: 300 });
      await h.start();
      const started = Date.now();
      const error = await failure(h.request('hang', null, { timeoutMs: 300 }));
      const took = Date.now() - started;
      check('시간 초과로 끝난다', error?.code === 'timeout', show(error));
      check('제한 시간과 기다림을 더한 0.6초쯤에 돌아온다', took >= 550 && took < 3_000, `${took}ms`);
    },
  },
  {
    id: 'crash-pending',
    role: '사고 복구',
    title: '일하던 도중 버그로 죽는다',
    why: '답을 기다리는 화면이 영원히 돌아가고, 이유를 알 수 없게 됩니다.',
    setup: '아무도 잡지 않은 에러로 죽입니다. 옆에서 다른 요청도 기다리고 있습니다.',
    async run({ check, host }) {
      const h = host();
      await h.start();
      const first = h.status().pid;
      const other = failure(h.request('slow', { ms: 60_000 }));
      const error = await failure(h.request('bug'));
      check('기다리던 요청이 모두 바로 실패한다', error?.code === 'process_exited' && (await other)?.code === 'process_exited', show(error));
      check('죽기 직전 출력에서 이유를 볼 수 있다', !!error?.output.includes('보고서.pdf를 해석하다 실패했습니다') && error.output.includes('파일 3개를 읽었습니다'), error?.output || '출력 없음');
      const ready = await until(() => h.status().state === 'running');
      check('새 프로세스로 다시 시작한다', ready && h.status().pid !== first, `pid ${first} → ${h.status().pid}`);
    },
  },
  {
    id: 'crash-loop',
    role: '사고 복구',
    title: '켜자마자 계속 죽는다',
    why: '설정이 잘못됐는데 끝없이 다시 켜면 컴퓨터만 느려집니다.',
    setup: '시작하면 바로 죽는 프로세스입니다. 재시작은 2번까지로 정했습니다.',
    async run({ check, host }) {
      const h = host({ args: ['--crash-on-start'], restart: { maxRestarts: 2, baseDelayMs: 20 } });
      const error = await failure(h.start());
      check('2번 다시 켜 보고 포기한다', h.status().state === 'failed' && h.status().restarts === 2, `${h.status().state}, 재시작 ${h.status().restarts}회`);
      check('시작하지 못한 이유를 알려 준다', error?.code === 'start_failed' && error.output.includes('설정 파일을 찾을 수 없습니다'), error?.output || '출력 없음');
    },
  },
  {
    id: 'out-of-memory',
    role: '사고 복구',
    title: '메모리를 다 써 버린다',
    why: '아주 큰 파일을 읽다가 생깁니다. 같은 프로세스였다면 앱 전체가 꺼집니다.',
    setup: '메모리를 64MB로 묶고, 끝없이 메모리를 쓰게 합니다.',
    async run({ check, host }) {
      const h = host({ execArgv: ['--max-old-space-size=64'] });
      await h.start();
      const error = await failure(h.request('memory'));
      check('그 일만 실패한다', error?.code === 'process_exited', show(error));
      const ready = await until(() => h.status().state === 'running');
      check('앱 쪽은 멀쩡하고 다시 일을 받는다', ready && (await h.request('echo', 1)) === 1, h.status().state);
    },
  },
  {
    id: 'hang',
    role: '사고 복구',
    title: '죽지도 않고 멈춰 버린다',
    why: '프로세스는 살아 있어서, 켜져 있는지만 보면 알아채지 못합니다.',
    setup: '무한 반복에 빠뜨립니다. 0.1초마다 확인하고 0.7초 동안 답이 없으면 멈춘 것으로 봅니다.',
    async run({ check, host }) {
      const h = host({ health: { intervalMs: 100, timeoutMs: 700 } });
      await h.start();
      const error = await failure(h.request('hang'));
      check('멈춘 것을 찾아 끝낸다', error?.code === 'process_exited' && !!h.status().lastError?.includes('건강 검사'), h.status().lastError ?? show(error));
      check('다시 시작한다', await until(() => h.status().state === 'running'), h.status().state);
    },
  },
  {
    id: 'long-compute',
    role: '사고 복구',
    title: '멈춘 것이 아니라 오래 걸리는 계산이다',
    why: '큰 PDF를 분석하는 정상적인 일을 멈춘 것으로 오해해 죽이면 안 됩니다.',
    setup: '건강 검사는 위와 같고, 2초 동안 막는 계산에 "5초까지는 막을 수 있다"고 미리 알립니다.',
    async run({ check, host }) {
      const h = host({ health: { intervalMs: 100, timeoutMs: 700 } });
      await h.start();
      const outcome = await h.request<string>('compute', { ms: 2_000 }, { mayBlockMs: 5_000 }).catch(show);
      check('끝까지 계산한다', outcome === '계산 끝', outcome);
      check('프로세스를 죽이지 않았다', h.status().restarts === 0 && h.status().state === 'running', `재시작 ${h.status().restarts}회`);
    },
  },
  {
    id: 'stop-tree',
    role: '뒷정리',
    title: '작업자가 띄운 프로그램까지 끝낸다',
    why: '변환기나 git 같은 프로그램이 앱을 끈 뒤에도 남아 있을 수 있습니다.',
    setup: '작업자가 다른 프로그램을 띄운 뒤 멈춰 버린 상태에서 정지합니다.',
    async run({ check, host, track }) {
      const h = host({ stopTimeoutMs: 200 });
      await h.start();
      const worker = track(h.status().pid!);
      const child = track(await h.request<number>('spawnChild'));
      void failure(h.request('hang'));
      await h.stop();
      check('작업자가 끝났다', await until(() => !alive(worker)), alive(worker) ? '남아 있음' : '끝남');
      check('딸린 프로그램도 끝났다', await until(() => !alive(child)), alive(child) ? '남아 있음' : '끝남');
    },
  },
  {
    id: 'app-killed',
    role: '뒷정리',
    title: '앱이 갑자기 꺼진다',
    why: '작업 관리자로 앱을 끄면 정리할 틈이 없습니다.',
    setup: '앱을 대신하는 프로세스가 작업자를 띄우게 한 뒤, 그 앱을 강제로 끝냅니다.',
    async run({ check, track }) {
      const app = spawn(process.execPath, [join(import.meta.dirname, 'sandboxParent.mjs')], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      let errors = '';
      app.stderr.on('data', (chunk) => (errors += String(chunk)));
      const line = await new Promise<string>((resolve, reject) => {
        app.stdout.once('data', (chunk) => resolve(String(chunk)));
        app.once('exit', () => reject(new Error(`시험용 앱이 시작하지 못했습니다: ${errors.slice(0, 500)}`)));
      });
      const [worker, child] = (JSON.parse(line) as [number, number]).map(track) as [number, number];
      app.kill('SIGKILL');
      check('작업자가 스스로 끝난다', await until(() => !alive(worker)), alive(worker) ? '남아 있음' : '끝남');
      // POSIX에서는 작업자가 스스로 끝날 때 딸린 프로그램까지 끝내지 않는다. 작업자의 onShutdown이나 처리기가 맡는다
      if (process.platform === 'win32') check('딸린 프로그램도 남지 않는다', await until(() => !alive(child)), alive(child) ? '남아 있음' : '끝남');
    },
  },
  {
    id: 'stop-while-starting',
    role: '뒷정리',
    title: '켜지는 도중에 끈다',
    why: '창을 열자마자 닫으면, 껐는데 뒤늦게 살아나는 일이 생깁니다.',
    setup: '시작을 기다리지 않고 바로 정지합니다.',
    async run({ check, host }) {
      const h = host();
      const states: ProcessState[] = [];
      h.onStatusChange((s) => states.push(s.state));
      const starting = failure(h.start());
      await h.stop();
      const error = await starting;
      await sleep(300);
      check('시작은 취소로 끝난다', error?.code === 'cancelled', show(error));
      check('다시 살아나지 않는다', h.status().state === 'stopped' && !h.status().pid, states.join(' → '));
    },
  },
  {
    id: 'pool-limit',
    role: '여러 개 나눠 돌리기',
    title: '정한 수만큼만 동시에 돌린다',
    why: '에이전트 20개를 한꺼번에 띄우면 컴퓨터가 버티지 못합니다.',
    setup: '프로세스 3개짜리 풀에 일 8개를 맡깁니다.',
    async run({ check, pool }) {
      const p = pool(3);
      let busiest = 0;
      const started: number[] = [];
      p.onStatusChange((s) => (busiest = Math.max(busiest, s.workers.filter((w) => w.busy).length)));
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => p.run('agent', { steps: 3, stepMs: 30 }, { onStart: () => started.push(i) })),
      );
      check('동시에 도는 일은 3개까지다', busiest === 3, `가장 많을 때 ${busiest}개`);
      check('8개가 모두 끝난다', results.every((r) => r === '3단계 완료'), `${results.length}개 완료`);
      // 처음 셋은 프로세스가 켜지는 속도에 따라 순서가 바뀔 수 있어, 줄 서 있던 일만 본다
      const waited = started.filter((i) => i >= 3);
      check('줄 서 있던 일은 맡긴 순서대로 시작한다', waited.join() === '3,4,5,6,7', waited.map((i) => i + 1).join(' → '));
    },
  },
  {
    id: 'pool-one-dies',
    role: '여러 개 나눠 돌리기',
    title: '하나가 죽어도 나머지는 계속한다',
    why: '에이전트 하나의 실수로 다른 에이전트의 일까지 날아가면 안 됩니다.',
    setup: '프로세스 3개에 일 6개를 맡기고, 두 번째 일을 도중에 죽입니다.',
    async run({ check, pool }) {
      const p = pool(3);
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => failure(p.run('agent', { steps: 5, stepMs: 30, dieAt: i === 1 ? 2 : undefined }))),
      );
      const failed = results.flatMap((error, i) => (error ? [i + 1] : []));
      check('죽은 일만 실패한다', failed.join() === '2', `실패한 일: ${failed.join(', ') || '없음'}`);
      check('실패한 이유가 남는다', !!results[1]?.output.includes('2단계에서 죽습니다'), results[1]?.output || '출력 없음');
      check('죽은 자리도 다시 준비된다', await until(() => p.status().workers.every((w) => w.state === 'running')), p.status().workers.map((w) => w.state).join(', '));
    },
  },
  {
    id: 'pool-cancel',
    role: '여러 개 나눠 돌리기',
    title: '하나만 취소한다',
    why: '말을 안 듣는 에이전트 하나를 강제로 끝내도 옆의 일은 끊기지 않아야 합니다.',
    setup: '프로세스 2개에 일 3개를 맡깁니다. 취소를 무시하는 첫째와, 줄 서 있는 셋째를 취소합니다.',
    async run({ check, pool, workFile }) {
      const p = pool(2, { cancelGraceMs: 300 });
      const waiting = workFile();
      const first = new AbortController();
      const third = new AbortController();
      let bothRunning = 0;
      const onStart = () => void (bothRunning += 1);
      const a = failure(p.run('agent', { steps: 300, stepMs: 20, ignoreCancel: true }, { signal: first.signal, onStart }));
      const b = failure(p.run('agent', { steps: 30, stepMs: 30 }, { onStart }));
      const c = failure(p.run('agent', { steps: 1, stepMs: 1, file: waiting.path }, { signal: third.signal }));
      await until(() => bothRunning === 2);
      third.abort();
      first.abort();
      const [ea, eb, ec] = await Promise.all([a, b, c]);
      check('첫째는 강제로 끝난다', ea?.code === 'cancelled' && ea.forced, show(ea));
      check('둘째는 끝까지 간다', eb === undefined, eb ? show(eb) : '완료');
      check('셋째는 시작도 하지 않는다', ec?.code === 'cancelled' && waiting.count() === 0, `${show(ec)}, 파일 고친 횟수 ${waiting.count()}`);
    },
  },
  {
    id: 'pool-full',
    role: '여러 개 나눠 돌리기',
    title: '줄이 너무 길면 거절한다',
    why: '끝없이 쌓으면 메모리만 차고, 사용자는 왜 늦는지 모릅니다.',
    setup: '프로세스 1개, 대기 2개까지인 풀에 일 5개를 맡깁니다.',
    async run({ check, pool }) {
      const p = pool(1, { maxQueue: 2 });
      const results = await Promise.all(Array.from({ length: 5 }, () => failure(p.run('agent', { steps: 2, stepMs: 20 }))));
      const refused = results.filter((error) => error?.code === 'queue_full').length;
      check('3개를 받고 2개는 바로 거절한다', refused === 2 && results.filter((e) => !e).length === 3, `완료 ${results.filter((e) => !e).length}개, 거절 ${refused}개`);
    },
  },
];
