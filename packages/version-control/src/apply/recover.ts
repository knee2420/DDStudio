import type { FileContent, FileOperation, FolderMove, RecoverResult, WorkspaceHost } from '../contract/types';
import { sameContent } from '../lib/content';

type State = Map<string, FileContent | null>;

/**
 * 반영하다 앱이 꺼진 것을 마저 한다. operations와 folders는 반영하기 전에 적어 둔 것 그대로다.
 * 그사이 누가 고쳐 마저 할 수 없는 파일이 있으면 나머지를 모두 되돌린다. 누가 고친 그 파일은 그대로 둔다.
 */
export async function recoverOperations(
  host: WorkspaceHost,
  operations: readonly FileOperation[],
  folders: readonly FolderMove[],
  merge: (path: string, base: string, local: string, external: string) => string | null,
): Promise<RecoverResult> {
  const [first, last]: [State, State] = [new Map(), new Map()];
  /** 하다 만 모습. 옮기기만 하고 아직 고치지 않았거나, 지우기만 하고 아직 쓰지 않았다 */
  const half = new Map<string, FileContent | null>();
  // 대소문자만 바꾸는 것은 앞뒤가 같은 파일이라 따로 한다
  const isCaseOnly = (operation: FileOperation) => operation.type === 'move' && operation.from !== operation.to && operation.from.toLowerCase() === operation.to.toLowerCase();
  const renames = operations.flatMap((operation) => (operation.type === 'move' && isCaseOnly(operation) ? [operation] : []));
  const others = operations.filter((operation) => !isCaseOnly(operation));

  for (const operation of others) {
    if (operation.type === 'write') first.set(operation.path, operation.expected);
    else if (operation.type === 'move') first.set(operation.to, null);
  }
  for (const operation of others) {
    if (operation.type === 'write') continue;
    const path = operation.type === 'move' ? operation.from : operation.path;
    first.set(path, operation.expected);
    last.set(path, null);
  }
  for (const operation of others) {
    if (operation.type === 'delete') continue;
    const path = operation.type === 'move' ? operation.to : operation.path;
    if (last.has(path)) half.set(path, null);
    else if (operation.type === 'move') half.set(path, operation.expected);
    last.set(path, operation.content);
  }
  for (const { from, to, expected, content } of renames) {
    const isRenamed = (await host.read(from)) === null;
    first.set(isRenamed ? to : from, expected);
    last.set(isRenamed ? to : from, content);
  }

  const conflicts: string[] = [];
  const goal = new Map(last);
  for (const [path, start] of first) {
    // 옮긴 뒤에 고쳤으면 옮기던 내용을 바탕으로 견준다
    const moved = others.find((operation) => operation.type === 'move' && operation.to === path);
    const before = moved?.type === 'move' && start === null && !sameContent(await host.read(moved.from), moved.expected) ? moved.expected : start;
    const [current, after] = [await host.read(path), last.get(path) ?? null];
    if (sameContent(current, start) || sameContent(current, after) || (half.has(path) && sameContent(current, half.get(path)!))) continue;
    if (before !== null && current !== null && sameContent(before, after)) {
      goal.set(path, current);
      continue;
    }
    const text = typeof before === 'string' && typeof current === 'string' && typeof after === 'string' ? merge(path, before, current, after) : null;
    if (text === null) conflicts.push(path);
    else goal.set(path, text);
  }

  const goTo = async (state: State, moves: readonly FolderMove[]) => {
    // 지울 것을 먼저 지운다. 폴더째 옮기면 새 자리로 따라간다
    if (state === goal) for (const operation of others) if (operation.type === 'delete' && goal.get(operation.path) === null && (await host.read(operation.path)) !== null) await host.remove(operation.path);
    for (const { from, to } of moves) await host.moveFolder?.(from, to).catch(() => false);
    const kept = new Set(conflicts);
    // 누가 고친 파일이 폴더를 따라 옛 자리로 돌아왔다
    for (const operation of others) if (operation.type === 'move' && kept.has(operation.to) && (await host.read(operation.from)) !== null) kept.add(operation.from);
    const wanted = [...state].filter(([path]) => !kept.has(path));
    for (const isRemoving of [true, false]) {
      for (const [path, content] of wanted) {
        const current = await host.read(path);
        if ((content === null) !== isRemoving || sameContent(current, content)) continue;
        if (content === null) await host.remove(path);
        else await host.write(path, content, current);
      }
    }
  };
  try {
    if (conflicts.length > 0) {
      await goTo(first, folders.map(({ from, to }) => ({ from: to, to: from })));
      for (const { from, to } of renames) if ((await host.read(from)) === null) await host.move(to, from);
      return { ok: false, error: '그사이 고친 파일이 있어 되돌렸습니다', conflicts };
    }
    await goTo(goal, folders);
    for (const { from, to } of renames) if ((await host.read(from)) !== null) await host.move(from, to);
    return { ok: true, changedPaths: [...new Set([...last.keys(), ...renames.map(({ to }) => to)])] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error), conflicts };
  }
}
