import type { UpdatePort } from '../src/update/index';

export type Outcome = 'update' | 'none' | 'check-fails' | 'download-fails';
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createFakePort(outcome: Outcome, onInstall: () => void, stepMs = 60): UpdatePort {
  let attempts = 0;
  return {
    async check() {
      await wait(stepMs * 3);
      if (outcome === 'check-fails') throw new Error('인터넷에 연결되지 않았습니다');
      return outcome === 'none' ? null : { version: '1.2.0' };
    },
    async download(onProgress) {
      attempts += 1;
      for (let percent = 10; percent <= 100; percent += 10) {
        await wait(stepMs);
        // 처음 한 번만 실패해 다시 받기를 볼 수 있다
        if (outcome === 'download-fails' && attempts === 1 && percent === 50) throw new Error('받는 도중 연결이 끊겼습니다');
        onProgress(percent);
      }
    },
    install: onInstall,
  };
}
