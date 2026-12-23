import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { serveProcess } from '../src/worker.ts';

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
  // 이벤트 루프를 막아 멈춘 프로세스를 흉내 낸다
  hang: () => {
    for (;;);
  },
  spawnChild: () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).pid,
});

if (process.argv.includes('--crash-on-start')) process.exit(9);
