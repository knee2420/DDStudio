import { context, propagation, trace, type ContextManager } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import type { Telemetry } from '../core/telemetry';

/** `await` 뒤에도 지금 재고 있는 것을 기억한다. `createTelemetry`의 `context`에 넘긴다 */
export const asyncContext = (): ContextManager => new AsyncLocalStorageContextManager();

/**
 * 스스로 재는 라이브러리(Google ADK 등)가 잰 것을 이 telemetry로 받는다. 프로세스마다 하나만 된다.
 * 라이브러리를 불러오기 전에 부른다. 돌려준 함수로 되돌린다
 */
export function installGlobalTracing({ otel }: Pick<Telemetry, 'otel'>): () => void {
  if (!trace.setGlobalTracerProvider(otel.tracerProvider)) throw new Error('이 프로세스에는 이미 다른 측정이 이어져 있습니다');
  context.setGlobalContextManager(otel.contextManager);
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  return () => {
    trace.disable();
    context.disable();
    propagation.disable();
  };
}
