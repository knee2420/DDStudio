import { createCapabilityToken, definePlugin } from '@embedpdf/core';
import type { ChangeOp, ChangeResult, DocumentHandle } from '@embedpdf/engine-core/runtime';
import { HistoryToken } from '@embedpdf/react/history';
import type { ApprovePdfCommand, PdfSession } from '../../../contract/pdf';
import { createPdfSession } from './commands';
import type { PdfWriter } from './writer';

export interface ViewSession extends PdfSession {
  setApprove(approve: ApprovePdfCommand | undefined): void;
  /** 사용자든 에이전트든 문서를 바꾸면 부른다 */
  onChanged(listener: () => void): () => void;
}
export const SessionToken = createCapabilityToken<ViewSession>('ddstudio.session');

/** 명령이 바꾼 것을 사용자가 그린 것과 같은 실행 취소 기록에 쌓는다 */
export const sessionPlugin = () =>
  definePlugin({
    id: 'ddstudio.session',
    scope: 'document',
    token: SessionToken,
    requires: [HistoryToken],
    create: (ctx) => {
      const settle = () => {
        ctx.changes.sendHolds();
        return ctx.changes.whenSettled();
      };
      const step = async (direction: 'undo' | 'redo') => {
        const history = ctx.get(HistoryToken);
        if (!(direction === 'undo' ? history.canUndo() : history.canRedo())) return false;
        history[direction]();
        await settle();
        return true;
      };
      /** 새 표시에 번호를 먼저 붙여야 엔진이 답하기 전에도 화면에 바로 보인다 */
      const numbered = async (ops: readonly ChangeOp[]) => {
        const count = ops.filter((op) => op.type === 'annotations.create').length;
        if (count > 0) await ctx.changes.reserveObjectNumbers(count);
        return ops.map((op) => {
          const objectNumber = op.type === 'annotations.create' ? ctx.changes.takeObjectNumber() : null;
          return objectNumber === null ? op : ({ ...op, objectNumber } as ChangeOp);
        });
      };
      const writer: PdfWriter = {
        apply: async (label, ops) => ctx.changes.stage({ label: { key: `ddstudio.${label}` }, ops: await numbered(ops) }).result,
        async verb<T extends { meta: ChangeResult['meta'] }>(label: string, send: (doc: DocumentHandle, opId: string) => PromiseLike<T>) {
          let answer: T | undefined;
          await ctx.changes.stage({
            label: { key: `ddstudio.${label}` },
            send: async (doc, { opId }): Promise<ChangeResult> => {
              const result: T = await send(doc, opId);
              answer = result;
              return { items: [], meta: result.meta };
            },
          }).result;
          return answer!;
        },
        undo: () => step('undo'),
        redo: () => step('redo'),
        settle,
        forget: () => ctx.get(HistoryToken).clear(),
      };
      let approve: ApprovePdfCommand | undefined;
      const session = createPdfSession({ doc: ctx.doc, writer, approve: (request) => approve?.(request) ?? Promise.resolve(false) });
      const listeners = new Set<() => void>();
      ctx.cleanup(ctx.doc.events.subscribe(() => listeners.forEach((listener) => listener())));
      return {
        api: {
          run: session.run,
          setApprove: (next) => void (approve = next),
          onChanged(listener) {
            listeners.add(listener);
            return () => void listeners.delete(listener);
          },
        },
      };
    },
  });
