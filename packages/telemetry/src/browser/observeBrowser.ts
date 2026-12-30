import { onCLS, onFCP, onINP, onLCP, type Metric } from 'web-vitals';
import type { Telemetry } from '../core/telemetry';
import { observeStalls } from './observeStalls';

export interface BrowserOptions {
  /** 이보다 오래 화면을 붙잡은 일을 남긴다. 기본 50 */
  longTaskMs?: number;
  /** 멈췄을 때 커서 밑에 있던 것의 종류를 이 HTML 속성에서 읽는다. 종류의 이름만 담는 속성이어야 한다 */
  pointedAttribute?: string;
}

/** 크기를 다시 재느라 한 번 미뤘다는 브라우저의 알림이다. 잘못된 것이 없는데 진짜 오류를 덮는다 */
const HARMLESS = /^ResizeObserver loop/;

/**
 * 화면의 반응을 지켜본다. 화면을 붙잡은 일, 누른 뒤 반응까지의 시간, 받는 곳이 없는 오류를 남긴다.
 * 돌려준 함수로 그친다
 */
export function observeBrowser(telemetry: Pick<Telemetry, 'metric' | 'log' | 'flush'>, { longTaskMs = 50, pointedAttribute }: BrowserOptions = {}): () => void {
  const stop = new AbortController();
  const { signal } = stop;

  // web-vitals에는 그만 듣는 방법이 없다
  const vital = ({ name, value, rating }: Metric) => {
    if (!signal.aborted) telemetry.metric(`web.${name}`, value, name === 'CLS' ? '' : 'ms', { rating });
  };
  onFCP(vital);
  onLCP(vital);
  onCLS(vital);
  onINP(vital, { reportAllChanges: true });
  const stopStalls = observeStalls(telemetry, longTaskMs, pointedAttribute);

  window.addEventListener('error', (event) => HARMLESS.test(event.message) || telemetry.log.error('받는 곳이 없는 오류', event.error ?? event.message), { signal });
  window.addEventListener('unhandledrejection', (event) => telemetry.log.error('받는 곳이 없는 실패', event.reason), { signal });
  // 창이 숨으면 곧 닫힐 수 있다
  document.addEventListener('visibilitychange', () => document.hidden && void telemetry.flush(), { signal });

  return () => {
    stop.abort();
    stopStalls();
  };
}
