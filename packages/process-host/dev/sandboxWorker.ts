import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { serveProcess } from '../src/worker.ts';

const block = (ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end);
};

// 스토리북과 테스트가 함께 쓰는 하위 프로세스
serveProcess({
  echo: (params) => params,
  fail: () => {
    throw new Error('일부러 낸 에러');
  },
  slow: async ({ ms }: { ms: number }, { signal, notify }) => {
    try {
      await sleep(ms, undefined, { signal });
      return 'done';
    } catch {
      notify('slow/cancelled');
      throw new Error('취소됨');
    }
  },
  crash: () => process.exit(7),
  /** 실제 버그처럼, 아무도 잡지 않은 에러로 죽는다 */
  bug: () =>
    new Promise(() => {
      console.log('파일 3개를 읽었습니다');
      setTimeout(() => {
        throw new Error('보고서.pdf를 해석하다 실패했습니다');
      }, 10);
    }),
  // 이벤트 루프를 막아 멈춘 프로세스를 흉내 낸다
  hang: () => {
    for (;;);
  },
  /** 멈춘 것이 아니라 정말로 오래 걸리는 계산 */
  compute: ({ ms }: { ms: number }) => {
    block(ms);
    return '계산 끝';
  },
  memory: () => {
    const kept: number[][] = [];
    for (;;) kept.push(new Array<number>(1e6).fill(Math.random()));
  },
  spawnChild: () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).pid,
  /**
   * 에이전트가 파일을 하나씩 고치는 일을 흉내 낸다. 한 단계마다 file에 한 글자를 적어,
   * 취소한 뒤에도 정말 멈췄는지 밖에서 확인할 수 있다.
   */
  agent: async (job: { steps: number; stepMs: number; file?: string; ignoreCancel?: boolean; dieAt?: number }, { signal, progress }) => {
    for (let step = 1; step <= job.steps; step++) {
      await sleep(job.stepMs);
      if (signal.aborted && !job.ignoreCancel) throw new Error('취소를 듣고 멈췄습니다');
      if (step === job.dieAt) {
        console.error(`${step}단계에서 죽습니다`);
        process.exit(1);
      }
      if (job.file) appendFileSync(job.file, '.');
      progress(step);
    }
    return `${job.steps}단계 완료`;
  },
});

if (process.argv.includes('--crash-on-start')) {
  console.error('설정 파일을 찾을 수 없습니다');
  process.exit(9);
}
