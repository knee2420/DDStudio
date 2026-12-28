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

export function createSkillUpManager(registry: ProfileRegistry) {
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
      const profile = registry.get(profileId);
      if (!profile || summary.runs === 0) return [];
      const patches: ProfilePatch[] = [];

      for (const { tag } of summary.topFailureTags) {
        if (tag === 'missing_citation') {
          patches.push({
            id: `patch-${profileId}-citation`,
            profileId,
            reason: '출처 누락 실패가 반복됨 → 근거 검증 지침 강화',
            systemPromptAppend: '모든 핵심 주장에는 반드시 파일 경로와 줄 번호 또는 근거 ID를 함께 명시한다.',
          });
        } else if (tag === 'slow_or_bloated') {
          patches.push({
            id: `patch-${profileId}-fast-model`,
            profileId,
            reason: '토큰/지연 과다 → 경량 고속 모델(gemini-4-hydrogen)로 최적화',
            preferredModel: 'gemini-4-hydrogen',
          });
        } else if (tag === 'hallucinated_tool') {
          patches.push({
            id: `patch-${profileId}-read-only`,
            profileId,
            reason: '허용되지 않은 도구 호출 시도 → 읽기 전용 도구 정책 고정',
            toolPolicy: { allowWrite: false },
          });
        }
      }
      if (summary.avgScore < 0.8 && patches.length === 0) {
        patches.push({
          id: `patch-${profileId}-checklist`,
          profileId,
          reason: `평균 점수(${summary.avgScore})가 0.8 미만 → 출력 전 자체 검증 단계 추가`,
          systemPromptAppend: '최종 응답 전 요구사항 충족 여부와 근거 정확도를 1회 자체 점검한다.',
        });
      }
      return patches;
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
