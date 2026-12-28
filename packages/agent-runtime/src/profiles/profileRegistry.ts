import type { AgentProfile, McpServerRef, RuleDefinition, SkillDefinition } from '../contract/profile';
import type { ToolDefinition } from '../contract/types';
import { createRuleRegistry, type RuleRegistry } from './ruleRegistry';
import { createSkillRegistry, type SkillRegistry } from './skillRegistry';
import { scopeToolsForProfile, type ScopedToolsResult } from './toolScoping';

export interface ResolvedProfile {
  profile: AgentProfile;
  rules: RuleDefinition[];
  skills: SkillDefinition[];
  tools: ScopedToolsResult;
  compiledInstruction: string;
}

export interface ProfileRegistryOptions {
  profiles?: readonly AgentProfile[];
  rules?: RuleRegistry;
  skills?: SkillRegistry;
  mcpServers?: readonly McpServerRef[];
}

export function createProfileRegistry(options: ProfileRegistryOptions = {}) {
  const profiles = new Map<string, AgentProfile>();
  const history = new Map<string, AgentProfile[]>();
  const rules = options.rules ?? createRuleRegistry();
  const skills = options.skills ?? createSkillRegistry();
  const mcpServers = new Map<string, McpServerRef>();

  for (const srv of options.mcpServers ?? []) mcpServers.set(srv.id, srv);
  for (const profile of options.profiles ?? []) {
    profiles.set(profile.id, profile);
    history.set(profile.id, [profile]);
  }

  const mergeWithParent = (profile: AgentProfile, visited = new Set<string>()): AgentProfile => {
    if (!profile.extends) return profile;
    if (visited.has(profile.id)) throw new Error(`프로파일 순환 상속: ${profile.id}`);
    visited.add(profile.id);
    const parentRaw = profiles.get(profile.extends);
    if (!parentRaw) return profile;
    const parent = mergeWithParent(parentRaw, visited);
    return {
      ...parent,
      ...profile,
      systemPrompt: [parent.systemPrompt, profile.systemPrompt].filter(Boolean).join('\n\n'),
      ruleIds: [...new Set([...parent.ruleIds, ...profile.ruleIds])],
      skillIds: [...new Set([...parent.skillIds, ...profile.skillIds])],
      mcpServerIds: [...new Set([...parent.mcpServerIds, ...profile.mcpServerIds])],
      toolPolicy: {
        allow: profile.toolPolicy.allow ?? parent.toolPolicy.allow,
        deny: [...new Set([...(parent.toolPolicy.deny ?? []), ...(profile.toolPolicy.deny ?? [])])],
        allowWrite: profile.toolPolicy.allowWrite ?? parent.toolPolicy.allowWrite,
      },
    };
  };

  return {
    rules,
    skills,
    registerMcpServer(server: McpServerRef): void {
      mcpServers.set(server.id, server);
    },
    listMcpServers(): McpServerRef[] {
      return [...mcpServers.values()];
    },
    register(profile: AgentProfile): void {
      profiles.set(profile.id, profile);
      const versions = history.get(profile.id) ?? [];
      history.set(profile.id, [...versions, profile]);
    },
    update(id: string, updater: (current: AgentProfile) => Omit<AgentProfile, 'version'>): AgentProfile {
      const current = profiles.get(id);
      if (!current) throw new Error(`없는 프로파일입니다: ${id}`);
      const next: AgentProfile = { ...updater(current), id, version: current.version + 1 };
      this.register(next);
      return next;
    },
    rollback(id: string, version: number): AgentProfile {
      const found = history.get(id)?.find((item) => item.version === version);
      if (!found) throw new Error(`프로파일 ${id}의 v${version}을 찾을 수 없습니다`);
      profiles.set(id, found);
      return found;
    },
    versions(id: string): readonly AgentProfile[] {
      return history.get(id) ?? [];
    },
    get(id: string): AgentProfile | undefined {
      return profiles.get(id);
    },
    list(): AgentProfile[] {
      return [...profiles.values()];
    },
    /** 상속·규칙·스킬·MCP·도구 스코프를 모두 합성해 실행 가능한 프로파일로 해석한다 */
    resolve(id: string, allTools: readonly ToolDefinition[], prompt?: string): ResolvedProfile {
      const raw = profiles.get(id);
      if (!raw) throw new Error(`없는 프로파일입니다: ${id}`);
      const profile = mergeWithParent(raw);
      const resolvedRules = rules.resolveForProfile(profile.ruleIds);
      const resolvedSkills = skills.resolve(profile.skillIds, prompt);
      const scoped = scopeToolsForProfile(allTools, profile.toolPolicy, [...mcpServers.values()], profile.mcpServerIds);

      const sections: string[] = [`# Role: ${profile.name} (v${profile.version})`, profile.systemPrompt];
      if (resolvedRules.length > 0) {
        sections.push('## Rules', ...resolvedRules.map((r) => `- [${r.title}] ${r.content}`));
      }
      if (resolvedSkills.length > 0) {
        sections.push('## Active Skills', ...resolvedSkills.map((s) => `### ${s.name}\n${s.instructions}`));
      }

      return {
        profile,
        rules: resolvedRules,
        skills: resolvedSkills,
        tools: scoped,
        compiledInstruction: sections.join('\n\n'),
      };
    },
  };
}
export type ProfileRegistry = ReturnType<typeof createProfileRegistry>;
