import type { AgentErrorCode, AgentEvent, ToolDefinition } from '../contract/types';

export interface RunHookContext {
  sessionId: string;
  providerId: string;
  model?: string;
  profileId?: string;
  prompt: string;
}

export interface RuntimeHook {
  readonly id: string;
  beforeRun?(context: RunHookContext): void | Promise<void>;
  onEvent?(context: RunHookContext, event: AgentEvent): void;
  afterRun?(context: RunHookContext, outcome: { ok: boolean; errorCode?: AgentErrorCode }): void | Promise<void>;
  filterTools?(context: RunHookContext, tools: readonly ToolDefinition[]): readonly ToolDefinition[];
}

export function createHookRunner(initialHooks: readonly RuntimeHook[] = []) {
  const hooks: RuntimeHook[] = [...initialHooks];

  return {
    use(hook: RuntimeHook): () => void {
      hooks.push(hook);
      return () => {
        const idx = hooks.indexOf(hook);
        if (idx >= 0) hooks.splice(idx, 1);
      };
    },
    list(): readonly RuntimeHook[] {
      return [...hooks];
    },
    async runBefore(context: RunHookContext): Promise<void> {
      for (const hook of hooks) await hook.beforeRun?.(context);
    },
    emitEvent(context: RunHookContext, event: AgentEvent): void {
      for (const hook of hooks) hook.onEvent?.(context, event);
    },
    async runAfter(context: RunHookContext, outcome: { ok: boolean; errorCode?: AgentErrorCode }): Promise<void> {
      for (const hook of hooks) await hook.afterRun?.(context, outcome);
    },
    filterTools(context: RunHookContext, tools: readonly ToolDefinition[]): readonly ToolDefinition[] {
      return hooks.reduce<readonly ToolDefinition[]>((acc, hook) => (hook.filterTools ? hook.filterTools(context, acc) : acc), tools);
    },
  };
}
export type HookRunner = ReturnType<typeof createHookRunner>;
