import type { RuleDefinition } from '../contract/profile';

export function createRuleRegistry(initial: readonly RuleDefinition[] = []) {
  const rules = new Map<string, RuleDefinition>();
  for (const rule of initial) rules.set(rule.id, rule);

  return {
    register(rule: RuleDefinition): void {
      rules.set(rule.id, rule);
    },
    unregister(id: string): void {
      rules.delete(id);
    },
    get(id: string): RuleDefinition | undefined {
      return rules.get(id);
    },
    list(): RuleDefinition[] {
      return [...rules.values()].sort((a, b) => b.priority - a.priority);
    },
    /** 전역·워크스페이스 규칙과 프로파일 지정 규칙을 우선순위 순으로 합친다 */
    resolveForProfile(ruleIds: readonly string[]): RuleDefinition[] {
      const selected = new Map<string, RuleDefinition>();
      for (const rule of rules.values()) {
        if (rule.enabled === false) continue;
        if (rule.scope === 'global' || rule.scope === 'workspace') selected.set(rule.id, rule);
      }
      for (const id of ruleIds) {
        const found = rules.get(id);
        if (found && found.enabled !== false) selected.set(found.id, found);
      }
      return [...selected.values()].sort((a, b) => b.priority - a.priority);
    },
  };
}
export type RuleRegistry = ReturnType<typeof createRuleRegistry>;
