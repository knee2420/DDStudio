import { z } from 'zod';
import {
  createContextManager,
  createProfileRegistry,
  createRuleRegistry,
  createSkillRegistry,
  defineTool,
  type AgentProfile,
  type ContextItem,
  type ContextResolver,
  type HistoryTurn,
  type McpServerRef,
  type RuleDefinition,
  type ToolDefinition,
} from '../src/index';

export const SAMPLE_RULES: readonly RuleDefinition[] = [
  { id: 'rule-evidence', title: '근거 필수', content: '모든 핵심 판단에는 파일 경로나 출처 ID를 함께 제시한다.', scope: 'global', priority: 95 },
  { id: 'rule-korean', title: '간결한 한국어', content: '응답은 핵심 결론 → 근거 → 다음 액션 순으로 간결하게 작성한다.', scope: 'workspace', priority: 80 },
  { id: 'rule-readonly-sub', title: '서브에이전트 안전선', content: '서브에이전트는 문서를 직접 수정하지 않고 분석 보고서만 반환한다.', scope: 'profile', priority: 90 },
  { id: 'rule-schema-strict', title: '계약 스키마 준수', content: '계약 변경 시 하위 호환성과 Zod 검증 경계를 반드시 확인한다.', scope: 'profile', priority: 85 },
];

export const SAMPLE_SKILL_MARKDOWNS: readonly { id: string; markdown: string }[] = [
  {
    id: 'skill-spec-audit',
    markdown: `---
name: 스펙 정합성 감사
description: 요구사항 문서와 아키텍처 계약 간 불일치를 찾아낸다
triggers: 스펙, 감사, 계약, 정합성
tools: read_doc, search_graph, mcp_spec_linter
version: 1.2.0
---
1. 요구사항 항목을 ID별로 분해한다.
2. 현재 구현 파일과 계약 스키마를 1:1 대조한다.
3. 누락/충돌 항목은 심각도(P0/P1/P2)와 수정 제안을 함께 표로 정리한다.`,
  },
  {
    id: 'skill-context-pack',
    markdown: `---
name: 고밀도 컨텍스트 요약
description: 대용량 문서·PDF·Diff를 핵심 구조만 남겨 압축한다
triggers: 요약, 압축, PDF, diff
tools: read_doc, read_pdf_excerpt
version: 1.0.0
---
- 중복 문장과 장황한 서론을 제거하고 핵심 결정·수치·제약 조건만 유지한다.
- 원문 위치(uri + range)를 항상 보존한다.`,
  },
  {
    id: 'skill-evidence-verify',
    markdown: `---
name: 근거 교차 검증
description: 주장(Claim)을 2개 이상의 독립 소스로 교차 검증한다
triggers: 검증, 근거, evidence, 확인
tools: read_doc, search_graph, mcp_citation_db
version: 1.1.0
---
- 각 주장을 지지/반박하는 원문 발췌와 신뢰도(0~1)를 산출한다.
- 출처가 불명확한 항목은 Mark 인터랙션으로 사용자 확인을 요청한다.`,
  },
];

export const SAMPLE_MCP_SERVERS: readonly McpServerRef[] = [
  { id: 'spec-linter', label: 'MCP: Spec Linter', transport: 'stdio', tools: ['mcp_spec_linter'], enabled: true },
  { id: 'citation-db', label: 'MCP: Citation Index', transport: 'http', tools: ['mcp_citation_db'], enabled: true },
  { id: 'repo-graph', label: 'MCP: Code Graph', transport: 'ws', tools: ['mcp_code_graph'], enabled: true },
];

export const SAMPLE_PROFILES: readonly AgentProfile[] = [
  {
    id: 'orchestrator',
    name: 'Main Orchestrator',
    role: 'orchestrator',
    description: '목표를 분해하고 전문 서브에이전트를 병렬 조율·종합하는 주 에이전트',
    version: 1,
    systemPrompt: '사용자 목표를 하위 작업으로 분해하고, 각 전문 서브에이전트의 산출물을 종합해 최종 결론을 만든다.',
    preferredModel: 'gemini-4-carbon',
    ruleIds: ['rule-evidence', 'rule-korean'],
    skillIds: ['skill-spec-audit'],
    mcpServerIds: ['repo-graph'],
    toolPolicy: { allowWrite: true },
    defaultLimits: { minutes: 10, rounds: 15, costUsd: 1.0 },
  },
  {
    id: 'researcher',
    name: 'Source Researcher',
    role: 'specialist',
    description: '문서·PDF·외부 자료를 병렬 조사하고 핵심 근거를 추출하는 읽기 전용 서브에이전트',
    version: 1,
    systemPrompt: '지정된 자료와 링크 그래프를 탐색해 핵심 사실과 원문 발췌를 수집한다.',
    preferredModel: 'gemini-helium',
    ruleIds: ['rule-readonly-sub'],
    skillIds: ['skill-context-pack'],
    mcpServerIds: ['citation-db'],
    toolPolicy: { allowWrite: false, allow: ['read_*', 'search_*', 'mcp_citation_db'] },
    defaultLimits: { minutes: 4, rounds: 6, costUsd: 0.25 },
  },
  {
    id: 'architect',
    name: 'Spec Architect',
    role: 'specialist',
    description: '스펙 계약·모듈 경계·인터페이스 충돌을 분석하는 아키텍처 서브에이전트',
    version: 1,
    systemPrompt: '패키지 경계 규칙과 계약 타입을 대조해 구조적 결함과 개선안을 도출한다.',
    preferredModel: 'gemini-4-neon',
    ruleIds: ['rule-readonly-sub', 'rule-schema-strict'],
    skillIds: ['skill-spec-audit'],
    mcpServerIds: ['spec-linter', 'repo-graph'],
    toolPolicy: { allowWrite: false, allow: ['read_*', 'search_*', 'mcp_spec_linter', 'mcp_code_graph'] },
    defaultLimits: { minutes: 5, rounds: 6, costUsd: 0.35 },
  },
  {
    id: 'verifier',
    name: 'Evidence Verifier',
    role: 'verifier',
    description: '서브에이전트 산출물의 사실성·근거·누락을 교차 검증하는 판정 서브에이전트',
    version: 1,
    systemPrompt: '도출된 주장마다 원문 근거를 대조하고, 불확실한 항목은 Mark로 표시한다.',
    preferredModel: 'gemini-4-hydrogen',
    ruleIds: ['rule-readonly-sub', 'rule-evidence'],
    skillIds: ['skill-evidence-verify'],
    mcpServerIds: ['citation-db'],
    toolPolicy: { allowWrite: false, deny: ['write_*'] },
    defaultLimits: { minutes: 3, rounds: 5, costUsd: 0.15 },
  },
  {
    id: 'doc-editor',
    name: 'Document Editor',
    role: 'specialist',
    description: '승인 게이트를 거쳐 문서·아웃라인 변경을 반영하는 편집 에이전트',
    version: 1,
    systemPrompt: '검증된 수정안만 최소 diff로 문서에 반영한다. 쓰기 도구는 항상 승인을 거친다.',
    preferredModel: 'gemini-4-neon',
    ruleIds: ['rule-evidence'],
    skillIds: [],
    mcpServerIds: [],
    toolPolicy: { allowWrite: true, allow: ['read_doc', 'write_doc'] },
    defaultLimits: { minutes: 4, rounds: 6, costUsd: 0.2 },
  },
];

export function createSampleTools(): ToolDefinition[] {
  return [
    defineTool({
      name: 'read_doc',
      description: '워크스페이스 문서를 읽는다',
      input: z.object({ uri: z.string() }),
      effect: 'read',
      source: 'local',
      run: ({ uri }) => ({ uri, excerpt: `${uri} 핵심 본문: 계약 계층 분리 및 비동기 이벤트 스트리밍 규격.` }),
    }),
    defineTool({
      name: 'search_graph',
      description: '문서·심볼 링크 그래프를 검색한다',
      input: z.object({ query: z.string() }),
      effect: 'read',
      source: 'local',
      run: ({ query }) => ({ query, hits: ['src/contract/types.ts#L10', 'src/core/runtime.ts#L60'] }),
    }),
    defineTool({
      name: 'read_pdf_excerpt',
      description: '외부 PDF 자료의 특정 페이지를 발췌한다',
      input: z.object({ sourceId: z.string(), page: z.number() }),
      effect: 'read',
      source: 'local',
      run: ({ sourceId, page }) => ({ sourceId, page, text: '성능 목표: 병렬 5개 워커 동시 실행 시 p95 지연 1.8초 이내.' }),
    }),
    defineTool({
      name: 'write_doc',
      description: '문서에 변경을 저장한다 (쓰기 승인 필요)',
      input: z.object({ uri: z.string(), patch: z.string() }),
      effect: 'write',
      source: 'local',
      run: ({ uri, patch }) => ({ saved: true, uri, bytes: patch.length }),
    }),
    defineTool({
      name: 'mcp_spec_linter',
      description: 'MCP 스펙 린터로 계약 위반을 검사한다',
      input: z.object({ target: z.string() }),
      effect: 'read',
      source: 'mcp:spec-linter',
      run: ({ target }) => ({ target, issues: 0, passed: true }),
    }),
    defineTool({
      name: 'mcp_citation_db',
      description: 'MCP 출처 인덱스에서 근거를 대조한다',
      input: z.object({ claim: z.string() }),
      effect: 'read',
      source: 'mcp:citation-db',
      run: ({ claim }) => ({ claim, verified: true, confidence: 0.94 }),
    }),
    defineTool({
      name: 'mcp_code_graph',
      description: 'MCP 코드 의존성 그래프를 조회한다',
      input: z.object({ symbol: z.string() }),
      effect: 'read',
      source: 'mcp:repo-graph',
      run: ({ symbol }) => ({ symbol, callers: ['orchestrator.ts', 'runtime.ts'] }),
    }),
  ];
}

export function createSampleProfileRegistry() {
  const rules = createRuleRegistry(SAMPLE_RULES);
  const skills = createSkillRegistry();
  for (const s of SAMPLE_SKILL_MARKDOWNS) skills.registerMarkdown(s.id, s.markdown);
  return createProfileRegistry({
    profiles: SAMPLE_PROFILES,
    rules,
    skills,
    mcpServers: SAMPLE_MCP_SERVERS,
  });
}

export const SAMPLE_CONTEXT_RESOLVERS: readonly ContextResolver[] = [
  {
    kind: 'document',
    label: '문서 (Markdown/Code)',
    description: '활성 탭 및 참조 파일 원문',
    resolve: (item) => ({
      content: `파일: ${item.uri ?? item.title}\n핵심 내용: agent-runtime은 contract ← core / profiles / context / interactions / orchestration ← providers/* 경계를 유지한다.`,
    }),
  },
  {
    kind: 'ast_symbol',
    label: 'AST 심볼 정의',
    description: 'IDE급 타입/함수 시그니처와 호출 그래프',
    resolve: (item) => ({
      content: `Symbol: ${item.title}\nSignature: createOrchestrator(options: OrchestratorOptions): Orchestrator\nCallers: agentHostWorker.ts, playground.page.tsx`,
    }),
  },
  {
    kind: 'outline_node',
    label: '아웃라인 노드 트리',
    description: '구조화된 .outline 기획/스펙 노드 발췌',
    resolve: (item) => ({
      content: `Outline Branch: ${item.title}\n- 1. 메모리 관리 (Session / Compaction / Cache)\n- 2. 실행 제어 (Cancel / Stop / Steer / Pause)\n- 3. 멀티 오케스트레이션 (Parallel / DAG / Worker Pool)`,
    }),
  },
  {
    kind: 'pdf_source',
    label: '외부 PDF 자료',
    description: '작업 폴더 밖 참고 문서 발췌',
    resolve: (item) => ({
      content: `PDF 발췌 (${item.title}, p.12): 대용량 워크스페이스에서는 프롬프트 캐시 안정 접두사 비율을 60% 이상 유지하면 지연과 토큰 비용이 크게 절감된다.`,
    }),
  },
  {
    kind: 'git_diff',
    label: '버전 Diff',
    description: '현재 작업 트리의 변경 hunk 요약',
    resolve: (item) => ({
      content: `Diff (${item.title}):\n+ export function createContextManager()\n+ export function createOrchestrator()\n- Legacy single-session runner only`,
    }),
  },
  {
    kind: 'mark',
    label: '화면 짚기 (Mark)',
    description: '사용자가 문서/캔버스에 남긴 마크와 코멘트',
    resolve: (item) => ({
      content: `Mark [${item.title}]: 사용자가 3번 섹션의 병렬 취소 전파 조건을 명확히 문서화해 달라고 표시함.`,
    }),
  },
  {
    kind: 'evidence',
    label: '근거 카드 (Evidence)',
    description: '이전 검증 라운드에서 확보된 Claim + 출처',
    resolve: (item) => ({
      content: `Evidence (${item.title}): Claim #EV-104 검증 완료 (신뢰도 0.96, 출처: packages/agent-runtime/eslint.config.js#L4-L14).`,
    }),
  },
];

export const SAMPLE_CONTEXT_ITEMS: readonly ContextItem[] = [
  { id: 'ctx-rule', kind: 'document', role: 'rule', title: '아키텍처 경계 규칙', uri: '.dependency-cruiser.cjs', priority: 98, pinned: true, stable: true },
  { id: 'ctx-active', kind: 'document', role: 'edit', title: 'runtime.ts (편집 중)', uri: 'packages/agent-runtime/src/core/runtime.ts', priority: 92, stable: false },
  { id: 'ctx-ast', kind: 'ast_symbol', role: 'reference', title: 'createOrchestrator', uri: 'src/orchestration/orchestrator.ts#L84', priority: 86, stable: true },
  { id: 'ctx-outline', kind: 'outline_node', role: 'reference', title: 'runtime 제어요소.outline', uri: 'docs/runtime 제어요소.outline', priority: 82, stable: true },
  { id: 'ctx-mark', kind: 'mark', role: 'verify', title: 'L42 병렬 취소 조건 확인', priority: 88, stable: false },
  { id: 'ctx-evidence', kind: 'evidence', role: 'verify', title: 'EV-104 경계 검증 근거', priority: 74, stable: true },
  { id: 'ctx-diff', kind: 'git_diff', role: 'reference', title: '최근 변경 Diff (+420 / -18)', priority: 68, stable: false },
  { id: 'ctx-pdf', kind: 'pdf_source', role: 'material', title: '성능 벤치마크 리포트.pdf', priority: 55, stable: true },
];

export const SAMPLE_HISTORY: readonly HistoryTurn[] = [
  { id: 'h1', role: 'user', text: 'agent-runtime 패키지 뼈대를 잡으려 합니다. 먼저 메모리와 세션 요구사항을 정리해 주세요.', anchored: true },
  { id: 'h2', role: 'assistant', text: '세션 영속화, 상태 스코프, 컨텍스트 압축, 아티팩트 분리 저장 4가지 축으로 정리했습니다.', thought: 'ADK BaseSessionService와 local-store 매핑 가능성을 먼저 검토함...' },
  { id: 'h3', role: 'user', text: 'ACP SDK도 붙이고 사용자별로 ACP / 본인 API / 회사 API를 고르게 해 주세요.' },
  { id: 'h4', role: 'assistant', text: 'ModelRouter와 QuotaTracker를 코어에 두고 providers/acp, direct-api, managed로 격리하는 구조가 깔끔합니다.', thought: 'eslint-plugin-boundaries에서 provider 간 상호 참조 차단을 유지해야 함...' },
  { id: 'h5', role: 'user', text: '이제 Context Manager와 멀티 오케스트레이션 병렬 실행까지 스토리북으로 확인하고 싶습니다.' },
  { id: 'h6', role: 'assistant', text: '각 모듈별 전용 페이지와 전체를 한 번에 테스트할 수 있는 종합 Playground를 구성하겠습니다.' },
];

export function createSampleContextManager() {
  return createContextManager(SAMPLE_CONTEXT_RESOLVERS);
}
