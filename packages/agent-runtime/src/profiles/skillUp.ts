import type { AgentProfile, ProfilePatch, SkillUpRunRecord } from '../contract/profile';
import type { ProfileRegistry } from './profileRegistry';

export interface ProfilePerformanceSummary {
  profileId: string;
  version: number;
  runs: number;
  avgScore: number;
  avgLatencyMs: number;
  avgTokens: number;
  topFailureTags: readonly { tag: string; count: number }[];
}

/** 무엇을 어떻게 고칠지 하나. 번호는 프로파일마다 붙는다 */
export type SkillUpAdvice = Omit<ProfilePatch, 'profileId'>;
export interface SkillUpOptions {
  /** 집계를 보고 고칠 것을 정한다. 지침의 글과 모델은 앱이 안다 */
  advise(summary: ProfilePerformanceSummary): readonly SkillUpAdvice[];
}

export function createSkillUpManager(registry: ProfileRegistry, { advise }: SkillUpOptions) {
  const records: SkillUpRunRecord[] = [];
  let seq = 0;

  return {
    recordRun(input: Omit<SkillUpRunRecord, 'id' | 'at'>): SkillUpRunRecord {
      const entry: SkillUpRunRecord = { ...input, id: `eval-${++seq}`, at: Date.now() };
      records.push(entry);
      return entry;
    },
    listRuns(profileId?: string): readonly SkillUpRunRecord[] {
      return profileId ? records.filter((r) => r.profileId === profileId) : [...records];
    },
    summarize(profileId: string, version?: number): ProfilePerformanceSummary {
      const currentVersion = version ?? registry.get(profileId)?.version ?? 1;
      const filtered = records.filter((r) => r.profileId === profileId && r.profileVersion === currentVersion);
      const count = filtered.length;
      const failures = new Map<string, number>();
      for (const item of filtered) {
        for (const tag of item.failureTags) failures.set(tag, (failures.get(tag) ?? 0) + 1);
      }
      const topFailureTags = [...failures.entries()]
        .map(([tag, c]) => ({ tag, count: c }))
        .sort((a, b) => b.count - a.count);

      return {
        profileId,
        version: currentVersion,
        runs: count,
        avgScore: count ? Number((filtered.reduce((s, r) => s + r.score, 0) / count).toFixed(3)) : 0,
        avgLatencyMs: count ? Math.round(filtered.reduce((s, r) => s + r.latencyMs, 0) / count) : 0,
        avgTokens: count ? Math.round(filtered.reduce((s, r) => s + r.totalTokens, 0) / count) : 0,
        topFailureTags,
      };
    },
    /** 실패 패턴을 분석해 프로파일 최적화(Skill-up) 패치를 제안한다 */
    suggestPatches(profileId: string): ProfilePatch[] {
      const summary = this.summarize(profileId);
      if (!registry.get(profileId) || summary.runs === 0) return [];
      return advise(summary).map((advice) => ({ ...advice, id: `patch-${profileId}-${advice.id}`, profileId }));
    },
    /** 패치를 적용해 프로파일의 새 버전을 생성한다 (언제든 rollback 가능) */
    applyPatch(patch: ProfilePatch): AgentProfile {
      return registry.update(patch.profileId, (current) => ({
        ...current,
        preferredModel: patch.preferredModel ?? current.preferredModel,
        ruleIds: patch.addRuleIds ? [...new Set([...current.ruleIds, ...patch.addRuleIds])] : current.ruleIds,
        skillIds: patch.addSkillIds ? [...new Set([...current.skillIds, ...patch.addSkillIds])] : current.skillIds,
        mcpServerIds: patch.addMcpServerIds ? [...new Set([...current.mcpServerIds, ...patch.addMcpServerIds])] : current.mcpServerIds,
        systemPrompt: patch.systemPromptAppend ? `${current.systemPrompt}\n\n${patch.systemPromptAppend}` : current.systemPrompt,
        toolPolicy: patch.toolPolicy ? { ...current.toolPolicy, ...patch.toolPolicy } : current.toolPolicy,
      }));
    },
  };
}
export type SkillUpManager = ReturnType<typeof createSkillUpManager>;
