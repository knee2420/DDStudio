import type { PendingInteraction } from '../contract/interaction';
import type { InteractionRegistry } from './interactionRegistry';

interface PendingSlot {
  info: PendingInteraction;
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

export interface InteractionHistoryEntry {
  requestId: string;
  sessionId: string;
  kind: string;
  title: string;
  payload: unknown;
  response?: unknown;
  status: 'pending' | 'resolved' | 'cancelled';
  at: number;
}

/** 에이전트와 화면/외부 사용자 사이의 확장형 인터랙션 대기·응답 브리지 */
export function createInteractionBridge(registry: InteractionRegistry) {
  const pending = new Map<string, PendingSlot>();
  const history: InteractionHistoryEntry[] = [];
  const listeners = new Set<() => void>();
  let seq = 0;

  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    registry,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pending(): PendingInteraction[] {
      return [...pending.values()].map((slot) => slot.info);
    },
    history(): readonly InteractionHistoryEntry[] {
      return [...history];
    },
    async emit(sessionId: string, kind: string, rawPayload: unknown, signal?: AbortSignal): Promise<unknown> {
      const ext = registry.get(kind);
      if (!ext) throw new Error(`등록되지 않은 인터랙션 종류입니다: ${kind}`);
      const payload = registry.validatePayload(kind, rawPayload);
      const requestId = `ix-${++seq}`;
      const info: PendingInteraction = {
        requestId,
        sessionId,
        kind,
        title: ext.title,
        blocking: ext.blocking,
        payload,
        createdAt: Date.now(),
      };

      // 단방향 아티팩트/알림형 인터랙션(예: evidence 발행)은 대기하지 않고 즉시 완료
      if (!ext.blocking) {
        const ack = ext.responseSchema.parse({ acknowledged: true });
        history.push({ requestId, sessionId, kind, title: ext.title, payload, response: ack, status: 'resolved', at: Date.now() });
        notify();
        return ack;
      }

      if (signal?.aborted) throw new Error('인터랙션이 취소되었습니다');

      const record: InteractionHistoryEntry = { requestId, sessionId, kind, title: ext.title, payload, status: 'pending', at: Date.now() };
      history.push(record);

      return new Promise<unknown>((resolve, reject) => {
        const onAbort = () => {
          if (!pending.delete(requestId)) return;
          record.status = 'cancelled';
          notify();
          reject(new Error('인터랙션이 취소되었습니다'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });

        pending.set(requestId, {
          info,
          resolve: (value) => {
            signal?.removeEventListener('abort', onAbort);
            record.response = value;
            record.status = 'resolved';
            notify();
            resolve(value);
          },
          reject: (error) => {
            signal?.removeEventListener('abort', onAbort);
            record.status = 'cancelled';
            notify();
            reject(error);
          },
        });
        notify();
      });
    },
    respond(requestId: string, rawResponse: unknown): void {
      const slot = pending.get(requestId);
      if (!slot) throw new Error(`대기 중인 인터랙션이 없습니다: ${requestId}`);
      const validated = registry.validateResponse(slot.info.kind, rawResponse);
      pending.delete(requestId);
      slot.resolve(validated);
    },
    cancel(requestId: string): void {
      const slot = pending.get(requestId);
      if (!slot) return;
      pending.delete(requestId);
      slot.reject(new Error('사용자가 인터랙션을 취소했습니다'));
    },
    cancelSession(sessionId: string): void {
      for (const [id, slot] of pending.entries()) {
        if (slot.info.sessionId !== sessionId) continue;
        pending.delete(id);
        slot.reject(new Error('세션이 취소되어 인터랙션을 종료합니다'));
      }
    },
  };
}
export type InteractionBridge = ReturnType<typeof createInteractionBridge>;
