import { useState } from 'react';
import type { FileOperation, OperationConflict, VersionControl, WorkspaceHost } from '../src/index';
import { ConflictView } from '../src/react';

/** 거절한 것을 파일에 반영한다. 그사이 바뀐 파일이 있으면 먼저 묻는다 */
export function useApply(vc: VersionControl, host: WorkspaceHost, log: (message: string) => void, onDone: () => void) {
  const [pending, setPending] = useState<{ ready: FileOperation[]; conflicts: OperationConflict[] } | null>(null);

  const run = async (operations: FileOperation[]) => {
    const { operations: ready, conflicts, mergedPaths } = await vc.prepare(host, operations);
    if (mergedPaths.length) log(`그사이 고친 내용과 합침: ${mergedPaths.join(', ')}`);
    if (conflicts.length) {
      setPending({ ready, conflicts });
      return;
    }
    setPending(null);
    const result = await vc.apply(host, ready);
    log(result.ok ? `파일 ${result.changedPaths.length}개 되돌림: ${result.changedPaths.join(', ')}` : `실패: ${result.error}`);
    onDone();
  };
  const conflictView = pending && (
    <ConflictView conflicts={pending.conflicts} onCancel={() => setPending(null)} onResolve={(resolved) => void run([...pending.ready, ...resolved])} />
  );
  return { run, conflictView };
}
