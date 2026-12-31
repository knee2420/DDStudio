import type { FormatRegistry } from '../contract/format';
import type { ApplyResult, DiffTools, FileContent, FileOperation, FolderMove, OperationConflict, PreparedOperations, WorkspaceHost } from '../contract/types';
import { sameContent } from '../lib/content';
import { isInside } from '../lib/paths';
import { mergeTexts } from './merge';

/** 지금 파일과 견줘 바로 할 수 있는 일과 사람이 정해야 할 일로 나눈다. 파일은 고치지 않는다 */
export async function prepareOperations(host: WorkspaceHost, operations: readonly FileOperation[], formats: FormatRegistry, tools: DiffTools): Promise<PreparedOperations> {
  const ready: FileOperation[] = [];
  const conflicts: OperationConflict[] = [];
  const mergedPaths: string[] = [];
  const leaving = new Set(operations.flatMap((operation) => (operation.type === 'move' ? [operation.from] : operation.type === 'delete' ? [operation.path] : [])));

  for (const operation of operations) {
    const path = operation.type === 'move' ? operation.from : operation.path;
    // 이 자리에 있던 파일은 다른 일이 치운다
    const current = operation.type === 'write' && operation.expected === null && leaving.has(path) ? null : await host.read(path);
    const conflict = (reason: OperationConflict['reason'], more: Partial<OperationConflict> = {}) => conflicts.push({ operation, path, reason, current, ...more });

    if (operation.type === 'move') {
      // 이름의 대소문자만 다르면 같은 파일이다
      const occupied = operation.from.toLowerCase() === operation.to.toLowerCase() || leaving.has(operation.to) ? null : await host.read(operation.to);
      // 둘 다 같은 곳으로 옮겼다
      if (current === null && sameContent(occupied, operation.content)) continue;
      if (occupied !== null) {
        conflict('occupied', { path: operation.to, current: occupied });
        continue;
      }
    }
    if (sameContent(current, operation.expected)) {
      ready.push(operation);
      continue;
    }
    // 이미 바라던 모습이면 할 일이 없다
    if (operation.type === 'delete' ? current === null : operation.type === 'write' && sameContent(current, operation.content)) continue;
    if (current === null) conflict('missing');
    else if (operation.type === 'delete') conflict('changed');
    else if (operation.expected === null) conflict('occupied');
    else if (typeof current === 'string' && typeof operation.expected === 'string' && typeof operation.content === 'string') {
      const merge = mergeTexts(path, operation.expected, current, operation.content, formats, tools);
      if (merge.text === null) conflict('changed', { merge });
      else {
        mergedPaths.push(path);
        ready.push({ ...operation, content: merge.text, expected: current });
      }
    } else conflict('changed');
  }
  // 자리를 비워 줄 일이 충돌로 빠졌으면 그 자리로 갈 수 없다
  for (let isBlocked = conflicts.length > 0; isBlocked; ) {
    const staying = new Set(conflicts.map(({ operation }) => (operation.type === 'move' ? operation.from : operation.path)));
    const blocked = ready.find((operation) => (operation.type === 'move' ? operation.from !== operation.to && staying.has(operation.to) : operation.type === 'write' && operation.expected === null && staying.has(operation.path)));
    isBlocked = blocked !== undefined;
    if (!blocked || blocked.type === 'delete') break;
    const path = blocked.type === 'move' ? blocked.to : blocked.path;
    ready.splice(ready.indexOf(blocked), 1);
    conflicts.push({ operation: blocked, path, reason: 'occupied', current: await host.read(path) });
  }
  return { operations: ready, conflicts, mergedPaths };
}

/**
 * 정한 대로 파일을 고친다. 하나라도 실패하면 앞서 고친 것을 거꾸로 돌려놓는다.
 */
export async function applyOperations(host: WorkspaceHost, operations: readonly FileOperation[], folders: readonly FolderMove[] = []): Promise<ApplyResult> {
  const undo: Array<{ path: string; run: () => Promise<void> }> = [];
  const write = async (path: string, content: FileContent, expected: FileContent | null) => {
    await host.write(path, content, expected);
    undo.push({ path, run: () => (expected === null ? host.remove(path) : host.write(path, expected, content)) });
  };
  const remove = async (path: string, content: FileContent) => {
    await host.remove(path);
    undo.push({ path, run: () => host.write(path, content, null) });
  };
  const moves = operations.filter((operation) => operation.type === 'move');
  const sources = new Set(moves.map((move) => move.from));
  // 서로 자리를 바꾸는 것은 옮길 수 없어 지우고 다시 쓴다
  const tangled = moves.filter((move) => sources.has(move.to));
  const changedPaths = new Set<string>();

  try {
    for (const operation of operations) {
      const path = operation.type === 'move' ? operation.from : operation.path;
      if (operation.expected !== null && !sameContent(await host.read(path), operation.expected)) throw new Error(`${path}: 그사이 내용이 바뀌었습니다`);
    }
    // 새 파일이 들어갈 자리를 먼저 비운다
    for (const operation of operations) if (operation.type === 'delete') await remove(operation.path, operation.expected);
    for (const move of tangled) await remove(move.from, move.expected);
    const carried: FolderMove[] = [];
    for (const { from, to } of folders) {
      if (!(await host.moveFolder?.(from, to))) continue;
      undo.push({ path: from, run: async () => void (await host.moveFolder!(to, from)) });
      carried.push({ from, to });
    }
    for (const move of moves) {
      if (tangled.includes(move)) continue;
      if (!carried.some(({ from, to }) => isInside(move.from, from) && move.to === `${to}${move.from.slice(from.length)}`)) {
        await host.move(move.from, move.to);
        undo.push({ path: move.from, run: () => host.move(move.to, move.from) });
      }
      if (!sameContent(move.content, move.expected)) await write(move.to, move.content, move.expected);
    }
    for (const move of tangled) await write(move.to, move.content, null);
    for (const operation of operations) if (operation.type === 'write') await write(operation.path, operation.content, operation.expected);
    for (const operation of operations) for (const path of operation.type === 'move' ? [operation.from, operation.to] : [operation.path]) changedPaths.add(path);
    return { ok: true, changedPaths: [...changedPaths] };
  } catch (error) {
    const notRolledBack: string[] = [];
    for (const step of undo.reverse()) await step.run().catch(() => void notRolledBack.push(step.path));
    return { ok: false, error: error instanceof Error ? error.message : String(error), notRolledBack };
  }
}
