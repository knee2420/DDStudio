import type { CompletionPlace, CompletionState, InlineCompletion, InlineCompletionOptions } from '../contract/types';
import { cleanCompletion } from './clean';

const DELAY_MS = 600;

export function createInlineCompletion<P extends CompletionPlace>({ request, show, auto = () => true, delayMs = DELAY_MS }: InlineCompletionOptions<P>): InlineCompletion<P> {
  const listeners = new Set<() => void>();
  let state: CompletionState = { status: 'idle' };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let asking: AbortController | null = null;
  /** 받은 답과 그것을 받은 자리. 같은 글을 치고 있으면 이어 보인다 */
  let answer: { before: string; after: string; text: string } | null = null;
  /** 버리거나 실패한 자리 */
  let refused: string | null = null;

  const set = (next: CompletionState) => {
    if (state.status === next.status && next.status !== 'shown') return;
    const wasShown = state.status === 'shown';
    state = next;
    if (next.status === 'shown') show(next.text);
    else if (wasShown) show(null);
    listeners.forEach((listener) => listener());
  };
  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    asking?.abort();
    asking = null;
  };
  /** 앞서 받은 답이 지금 자리에서도 맞으면 남은 글 */
  const leftOf = (place: P): string | null => {
    if (!answer || place.after !== answer.after || !place.before.startsWith(answer.before)) return null;
    const typed = place.before.slice(answer.before.length);
    return answer.text.startsWith(typed) && typed !== answer.text ? answer.text.slice(typed.length) : null;
  };

  async function run(place: P, instruction: string | null): Promise<void> {
    const previous = state.status === 'shown' ? state.text : null;
    stop();
    const mine = (asking = new AbortController());
    set({ status: 'asking' });
    try {
      const text = cleanCompletion(await request(place, { signal: mine.signal, instruction, previous }), place);
      if (asking !== mine) return;
      asking = null;
      answer = text === '' ? null : { before: place.before, after: place.after, text };
      if (text === '') refused = place.before;
      set(text === '' ? { status: 'idle' } : { status: 'shown', text });
    } catch (error) {
      if (asking !== mine) return;
      asking = null;
      refused = place.before;
      set({ status: 'failed', error });
    }
  }

  return {
    moved(place) {
      stop();
      if (!place) return set({ status: 'idle' });
      const left = place.before === refused ? null : leftOf(place);
      if (left !== null) return set({ status: 'shown', text: left });
      if (place.before !== refused) refused = null;
      if (refused !== null || place.blockAfter.trim() !== '' || place.before.trim() === '' || !auto()) return set({ status: 'idle' });
      set({ status: 'waiting' });
      timer = setTimeout(() => {
        timer = null;
        if (auto()) void run(place, null);
        else set({ status: 'idle' });
      }, delayMs);
    },
    async ask(place, instruction) {
      refused = null;
      const left = instruction === undefined ? leftOf(place) : null;
      if (left === null) return run(place, instruction ?? null);
      stop();
      set({ status: 'shown', text: left });
    },
    offer(place, given) {
      const text = cleanCompletion(given, place);
      if (text === '') return;
      stop();
      refused = null;
      answer = { before: place.before, after: place.after, text };
      set({ status: 'shown', text });
    },
    accepted(left = null) {
      stop();
      if (left !== null) return set({ status: 'shown', text: left });
      answer = null;
      set({ status: 'idle' });
    },
    dismissed() {
      stop();
      if (answer) refused = answer.before;
      answer = null;
      set({ status: 'idle' });
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose() {
      stop();
      listeners.clear();
    },
  };
}
