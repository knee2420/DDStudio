import type { ModelRole } from './backend';
import type { TaskLimits } from './task';

export interface RuleDefinition {
  id: string;
  title: string;
  content: string;
  scope: 'global' | 'workspace' | 'profile';
  /** 숫자가 높을수록 우선 적용 */
  priority: number;
  enabled?: boolean;
}

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  /** 온디맨드 로드되는 지침 본문 */
  instructions: string;
  triggers?: readonly string[];
  recommendedTools?: readonly string[];
  version?: string;
}

export interface McpServerRef {
  id: string;
  label: string;
  transport: 'stdio' | 'http' | 'ws';
  /** 이 서버가 노출하는 도구 이름 목록 (선택) */
  tools?: readonly string[];
  enabled?: boolean;
}

export interface ToolScopePolicy {
  /** 허용할 도구 이름 패턴/목록 (비면 전체 허용 후 deny 적용) */
  allow?: readonly string[];
  /** 명시적 차단 도구 */
  deny?: readonly string[];
  /** 서브에이전트 읽기 전용 강제 여부 */
  allowWrite?: boolean;
}

export interface AgentProfile {
  id: string;
  name: string;
  role: ModelRole;
  description: string;
  /** 부모 프로파일 ID (상속 오버라이드) */
  extends?: string;
  version: number;
  systemPrompt: string;
  preferredModel?: string;
  temperature?: number;
  ruleIds: readonly string[];
  skillIds: readonly string[];
  mcpServerIds: readonly string[];
  toolPolicy: ToolScopePolicy;
  defaultLimits?: TaskLimits;
  tags?: readonly string[];
}

export interface SkillUpRunRecord {
  id: string;
  profileId: string;
  profileVersion: number;
  score: number;
  latencyMs: number;
  totalTokens: number;
  failureTags: readonly string[];
  at: number;
}

export interface ProfilePatch {
  id: string;
  profileId: string;
  reason: string;
  addRuleIds?: readonly string[];
  addSkillIds?: readonly string[];
  addMcpServerIds?: readonly string[];
  preferredModel?: string;
  systemPromptAppend?: string;
  toolPolicy?: Partial<ToolScopePolicy>;
}
