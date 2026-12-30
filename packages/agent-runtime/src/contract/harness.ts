/** 선언적 하네스 팩 · 검증 게이트 계약 (Markdown · Outline · Resource 전용). */

export type PackBundle = Readonly<Record<string, Readonly<Record<string, string>>>>;

export interface PackToolDeclaration {
  readonly file: string;
  readonly aliases?: string;
  readonly source?: string;
}

export interface PackManifest {
  readonly name: string;
  readonly version?: string;
  readonly description?: string;
  readonly compose?: Readonly<Record<string, readonly string[]>>;
  readonly tools?: readonly PackToolDeclaration[];
  readonly messages?: readonly string[];
  readonly proposal?: string;
  readonly inlineActions?: string;
  readonly settings?: string;
  readonly skills?: readonly string[];
}

export type ToolRiskLevel = 'read' | 'ui' | 'stage' | 'write';

export interface PackToolSpec {
  readonly name: string;
  readonly title?: string;
  readonly description: string;
  readonly operations?: readonly string[];
  readonly risk?: ToolRiskLevel;
  readonly execution?: 'client' | 'server';
  readonly parameters?: Readonly<Record<string, unknown>>;
}

export interface RegexSpec {
  readonly pattern: string;
  readonly flags?: string;
}

export interface SandboxPolicy {
  readonly version: number;
  readonly defaultPermissionMode: 'auto-stage' | 'ask' | 'plan';
  readonly riskPolicies: Readonly<Record<ToolRiskLevel, { readonly requireApprovalInModes: readonly string[] }>>;
  readonly blockedInPlanMode: readonly ToolRiskLevel[];
  readonly denyPathPatterns: readonly string[];
}

export interface ProposalConfig {
  readonly modes: readonly ('compose' | 'restyle' | 'restore')[];
  readonly candidateGates: readonly string[];
  readonly finalGates: readonly string[];
  readonly thresholds: {
    readonly restyleKeptWords: number;
    readonly diversity: number;
  };
}

export interface InlineActionSpec {
  readonly id: string;
  readonly label: string;
  readonly instruction: string;
  readonly surfaces: readonly ('markdown' | 'outline')[];
}

export interface GateTargetState {
  readonly content: string;
  readonly locked?: boolean;
  readonly maxChars?: number;
}

export interface GateCandidateInput {
  readonly title?: string;
  /** 대상 ID(Markdown 섹션/줄 ID 또는 Outline 노드 ID) → 제안 텍스트 */
  readonly targets: Readonly<Record<string, string>>;
  /** 선언된 출처 (`res:...`, `rev:...`, `orig:...`) */
  readonly sources?: readonly string[];
}

export interface GateContext {
  readonly mode: 'compose' | 'restyle' | 'restore';
  readonly targetLabel: string;
  /** 지정된 수정 대상 ID 집합 (null이면 제한 없음) */
  readonly allowedTargets: ReadonlySet<string> | null;
  /** 허용된 작업 범위(Scope) ID 집합 (null이면 제한 없음) */
  readonly scopeTargets: ReadonlySet<string> | null;
  readonly scopeLabel: string;
  /** 현재 문서의 대상별 상태(내용 · 잠금 · 글자 수 상한) */
  readonly targets: Readonly<Record<string, GateTargetState>>;
  /** 확인된 사실 말뭉치(현재 문서 + 이력 + 실제 열람한 리소스 본문) */
  readonly corpus: string;
  /** 실제로 열람한 리소스 경로 집합 */
  readonly readPaths: ReadonlySet<string>;
  /** `rev:` / `orig:` 이력 앵커 → 원문 텍스트 조회 함수 */
  readonly resolveHistoryTexts?: (anchors: readonly string[]) => readonly string[];
}

export interface GateReport {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly notes: readonly string[];
}
