import type { UpdateController, UpdatePort, UpdateState } from './types';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** 사용자가 누를 때만 받고 설치한다. 확인은 앱이 정한 때에 부른다. */
export function createUpdateController(port: UpdatePort): UpdateController {
  let state: UpdateState = { step: 'idle' };
  const listeners = new Set<(state: UpdateState) => void>();
  const set = (next: UpdateState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async check() {
      // 받는 중이거나 이미 받아 둔 것을 잃지 않는다
      if (state.step === 'checking' || state.step === 'downloading' || state.step === 'ready') return;
      set({ step: 'checking' });
      try {
        const found = await port.check();
        set(found ? { step: 'available', version: found.version } : { step: 'up-to-date' });
      } catch (error) {
        set({ step: 'error', during: 'check', message: messageOf(error) });
      }
    },

    async download() {
      const version = state.step === 'available' ? state.version : state.step === 'error' && state.during === 'download' ? state.version : undefined;
      if (version === undefined) return;
      set({ step: 'downloading', version, percent: 0 });
      try {
        await port.download((percent) => {
          // 늦게 온 진행률이 끝난 상태를 덮지 않게 한다
          if (state.step === 'downloading') set({ step: 'downloading', version, percent: Math.min(100, Math.max(state.percent, percent)) });
        });
        set({ step: 'ready', version });
      } catch (error) {
        set({ step: 'error', during: 'download', message: messageOf(error), version });
      }
    },

    install() {
      if (state.step !== 'ready') return false;
      port.install();
      return true;
    },
  };
}
