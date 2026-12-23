import type { ChangeOp, ChangeResult, DocumentHandle } from '@embedpdf/engine-core/runtime';

/** 변경을 보내고 되돌리는 방법. 화면에서는 뷰어의 실행 취소 기록을, Node에서는 아래 것을 쓴다 */
export interface PdfWriter {
  apply(label: string, ops: readonly ChangeOp[]): Promise<ChangeResult>;
  /** 엔진의 전용 함수로만 되는 변경. 결과의 meta로 되돌릴 수 있는지 안다 */
  verb<T extends { meta: ChangeResult['meta'] }>(label: string, send: (doc: DocumentHandle, opId: string) => PromiseLike<T>): Promise<T>;
  undo(): Promise<boolean>;
  redo(): Promise<boolean>;
  /** 되돌릴 수 없는 변경을 하기 직전과, 읽기 전에 보낼 것을 모두 보낸다 */
  settle(): Promise<void>;
  /** 되돌릴 수 없는 변경 뒤에 기록을 비운다 */
  forget(): void;
}

export function createDirectWriter(doc: DocumentHandle): PdfWriter {
  let undoable: string[] = [];
  let redoable: string[] = [];
  const record = <T extends { meta: ChangeResult['meta'] }>(opId: string, result: T): T => {
    if (result.meta.undoable) undoable.push(opId);
    redoable = [];
    return result;
  };
  const step = async (from: string[], to: string[]) => {
    const target = from.at(-1);
    if (!target) return false;
    const opId = crypto.randomUUID();
    await doc.apply({ undoOf: target }, { opId });
    from.pop();
    to.push(opId);
    return true;
  };
  return {
    async apply(_label, ops) {
      const opId = crypto.randomUUID();
      return record(opId, await doc.apply({ ops }, { opId }));
    },
    async verb(_label, send) {
      const opId = crypto.randomUUID();
      return record(opId, await send(doc, opId));
    },
    undo: () => step(undoable, redoable),
    redo: () => step(redoable, undoable),
    settle: async () => undefined,
    forget() {
      undoable = [];
      redoable = [];
    },
  };
}
