/** 부모-자식 AbortSignal 트리: 부모 취소 시 자식 일괄 취소, 자식 개별 취소는 형제에 영향 없음 */
export function createCancellationTree(rootSignal?: AbortSignal) {
  const controllers = new Map<string, AbortController>();
  const children = new Map<string, Set<string>>();

  const register = (id: string, parentId?: string): AbortSignal => {
    const controller = new AbortController();
    controllers.set(id, controller);
    if (parentId) {
      let set = children.get(parentId);
      if (!set) children.set(parentId, (set = new Set()));
      set.add(id);
      const parent = controllers.get(parentId);
      if (parent?.signal.aborted) controller.abort();
      else parent?.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
    if (rootSignal?.aborted) controller.abort();
    else rootSignal?.addEventListener('abort', () => controller.abort(), { once: true });
    return controller.signal;
  };

  const cancelNode = (id: string): void => {
    const controller = controllers.get(id);
    if (controller && !controller.signal.aborted) controller.abort();
    for (const childId of children.get(id) ?? []) cancelNode(childId);
  };

  const cancelAll = (): void => {
    for (const controller of controllers.values()) {
      if (!controller.signal.aborted) controller.abort();
    }
  };

  return {
    register,
    cancelNode,
    cancelAll,
    isAborted: (id: string) => controllers.get(id)?.signal.aborted ?? false,
  };
}
export type CancellationTree = ReturnType<typeof createCancellationTree>;
