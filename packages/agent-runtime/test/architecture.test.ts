import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  BUILTIN_INTERACTIONS,
  createAgentRuntime,
  createContextManager,
  createInteractionBridge,
  createInteractionRegistry,
  createModelRouter,
  createQuotaTracker,
  createSkillUpManager,
  defineInteraction,
  parseRateLimitHeaders,
  type AgentEvent,
} from '../src/index';
import { createAcpProvider, createMockAcpAgent } from '../src/providers/acp/index';
import { createDirectApiProvider } from '../src/providers/direct-api/index';
import { createManagedProvider } from '../src/providers/managed/index';
import { createDynamicScriptedProvider, createScriptedProvider } from '../src/providers/scripted/index';
import {
  createSampleContextManager,
  createSampleProfileRegistry,
  createSampleTools,
  SAMPLE_CONTEXT_ITEMS,
  SAMPLE_HISTORY,
} from '../dev/fixtures';
import { runMission } from '../dev/mission';
import { adviseSkillUp } from '../dev/prompts';

const collect = async (events: AsyncIterable<AgentEvent>) => {
  const all: AgentEvent[] = [];
  for await (const e of events) all.push(e);
  return all;
};

describe('1) Context Manager (확장형 Resolver · 예산 · 압축 · 캐시)', () => {
  it('신규 ContextResolver를 동적 등록하고 예산·압축·캐시 계획을 계산한다', async () => {
    const manager = createSampleContextManager();
    manager.registerResolver({
      kind: 'canvas_board',
      label: '캔버스 보드',
      resolve: (item) => ({ content: `보드 ${item.title}: 노드 12개 연결됨` }),
    });

    const pack = await manager.assemble({
      systemPrompt: '시스템 지시문',
      items: [
        ...SAMPLE_CONTEXT_ITEMS,
        { id: 'ctx-board', kind: 'canvas_board', role: 'reference', title: '아키텍처 캔버스', priority: 91, stable: false },
      ],
      history: SAMPLE_HISTORY,
      budget: { maxTokens: 480, reserveOutputTokens: 120 },
      keepRecentTurns: 2,
    });

    expect(pack.totalTokens).toBeLessThanOrEqual(pack.budgetTokens);
    expect(pack.entries.some((e) => e.id === 'ctx-board' && e.status !== 'dropped')).toBe(true);
    expect(pack.compactedHistoryCount).toBeGreaterThan(0);
    expect(pack.cachePlan.stablePrefixTokens).toBeGreaterThan(0);
    expect(pack.cachePlan.estimatedCacheRatio).toBeGreaterThan(0);
    expect(pack.renderedSystem).toContain('아키텍처 경계 규칙');
  });

  it('기본 리졸버가 없는 미등록 kind도 안전하게 폴백 해석한다', async () => {
    const manager = createContextManager();
    const pack = await manager.assemble({
      items: [{ id: 'x', kind: 'unknown_future_kind', role: 'material', title: '미래 자료', priority: 50 }],
      budget: { maxTokens: 500, reserveOutputTokens: 50 },
    });
    expect(pack.entries[0]?.content).toContain('unknown_future_kind');
  });
});

describe('2) 서브에이전트 프로파일 · Skill-up · 도구/MCP 격리', () => {
  it('서브에이전트별 Rule · Skill(SKILL.md 트리거) · MCP · 쓰기 권한을 격리한다', () => {
    const profiles = createSampleProfileRegistry();
    const tools = createSampleTools();

    const researcher = profiles.resolve('researcher', tools, '스펙 계약 정합성을 감사해줘');
    expect(researcher.tools.allowed.map((t) => t.name)).toContain('mcp_citation_db');
    expect(researcher.tools.allowed.map((t) => t.name)).not.toContain('write_doc');
    expect(researcher.tools.allowed.map((t) => t.name)).not.toContain('mcp_spec_linter');
    expect(researcher.skills.map((s) => s.id)).toContain('skill-spec-audit');
    expect(researcher.compiledInstruction).toContain('스펙 정합성 감사');
  });

  it('실패 패턴 기반 Skill-up 패치를 제안·적용하고 이전 버전으로 롤백할 수 있다', () => {
    const profiles = createSampleProfileRegistry();
    const skillUp = createSkillUpManager(profiles, { advise: adviseSkillUp });

    skillUp.recordRun({
      profileId: 'researcher',
      profileVersion: 1,
      score: 0.6,
      latencyMs: 5_000,
      totalTokens: 14_000,
      failureTags: ['missing_citation', 'slow_or_bloated'],
    });
    const patches = skillUp.suggestPatches('researcher');
    expect(patches.length).toBeGreaterThanOrEqual(2);

    const upgraded = skillUp.applyPatch(patches[0]!);
    expect(upgraded.version).toBe(2);
    expect(upgraded.systemPrompt).toContain('파일 경로');

    const rolledBack = profiles.rollback('researcher', 1);
    expect(rolledBack.version).toBe(1);
  });
});

describe('3) 백엔드 선택 (ACP · BYOK · Managed) & 할당량', () => {
  it('실제 @agentclientprotocol/sdk 기반 ACP Provider가 스트리밍·권한·사용량을 처리한다', async () => {
    let permissionAsked = false;
    const provider = createAcpProvider({
      connect: () =>
        createMockAcpAgent({
          thought: 'ACP 분석 중',
          chunks: ['안녕', ' ACP'],
          requestPermission: true,
        }),
      onPermission: async ({ options }) => {
        permissionAsked = true;
        return options[0]?.optionId ?? null;
      },
    });

    const runtime = createAgentRuntime({ providers: [provider] });
    const events = await collect(runtime.run({ providerId: 'acp', sessionId: 'acp-1', prompt: '테스트' }).events);

    expect(permissionAsked).toBe(true);
    expect(events.some((e) => e.type === 'thought' && e.delta === 'ACP 분석 중')).toBe(true);
    expect(events.filter((e) => e.type === 'text').map((e) => (e.type === 'text' ? e.delta : '')).join('')).toBe('안녕 ACP');
    expect(events.some((e) => e.type === 'usage')).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'done' });
  });

  it('Direct API(BYOK) 429 헤더 파싱 · Managed API 할당량 초과 · ModelRouter 폴백을 처리한다', async () => {
    const router = createModelRouter();
    const quota = createQuotaTracker({ limits: { maxTokens: 1_000, costUsd: 0.01, rounds: 3 }, lookupModel: (id) => router.getModel(id) });

    expect(parseRateLimitHeaders({ 'X-RateLimit-Remaining-Requests': '0', 'Retry-After': '12' })).toEqual({
      rpmRemaining: 0,
      tpmRemaining: null,
      retryAfterMs: 12_000,
    });

    const direct = createDirectApiProvider({
      baseUrl: 'https://local.test/v1',
      defaultModel: 'gemma-4-31b-it',
      onHeaders: (h) => quota.applyRateLimitHeaders(h),
      fetchImpl: async () => new Response('limit', { status: 429, headers: { 'x-ratelimit-remaining-requests': '0', 'retry-after': '5' } }),
    });
    const managed = createManagedProvider({
      onQuotaUpdate: (q) => quota.applyRemoteQuota(q),
      invoke: async () => ({
        chunks: ['회사 API 응답'],
        usage: { input: 600, output: 500 },
        quota: { remainingTokens: 0 },
      }),
    });

    const runtime = createAgentRuntime({ providers: [direct, managed], quota });
    const errEvents = await collect(runtime.run({ providerId: 'direct-api', sessionId: 's1', prompt: 'hi' }).events);
    expect(errEvents.at(-1)).toMatchObject({ type: 'error', code: 'rate_limited' });

    const fallback = router.resolve({ attempt: 1 });
    expect(fallback.usedFallback).toBe(true);

    const managedEvents = await collect(runtime.run({ providerId: 'managed', sessionId: 's2', prompt: 'hi' }).events);
    expect(managedEvents.at(-1)).toEqual({ type: 'done' });
    expect(quota.snapshot().status).toBe('exceeded');
  });
});

describe('4) 확장 인터랙션 (Mark · Evidence · 동적 Custom)', () => {
  it('비차단 Evidence 발행, 차단 Mark 응답, 동적 등록 커스텀 인터랙션을 처리한다', async () => {
    const registry = createInteractionRegistry(BUILTIN_INTERACTIONS);
    registry.register(
      defineInteraction({
        kind: 'signoff',
        title: '배포 승인',
        blocking: true,
        payloadSchema: z.object({ tag: z.string() }),
        responseSchema: z.object({ signed: z.boolean() }),
      }),
    );
    const bridge = createInteractionBridge(registry);

    const provider = createScriptedProvider([
      { interaction: { kind: 'evidence', payload: { claimId: 'c1', claim: 'ok', sourceUri: 'a.ts', excerpt: 'x', confidence: 0.9 } } },
      { interaction: { kind: 'mark', payload: { uri: 'a.md', range: 'L1', label: '확인', severity: 'question' } } },
      { interaction: { kind: 'signoff', payload: { tag: 'v1.0' } } },
      { text: ['완료'] },
    ]);

    const runtime = createAgentRuntime({ providers: [provider] });
    const run = runtime.run({
      providerId: 'scripted',
      sessionId: 'ix-s1',
      prompt: 'go',
      requestInteraction: (kind, payload) => bridge.emit('ix-s1', kind, payload),
    });

    const unsub = bridge.subscribe(() => {
      for (const req of bridge.pending()) {
        if (req.kind === 'mark') bridge.respond(req.requestId, { action: 'accept' });
        if (req.kind === 'signoff') bridge.respond(req.requestId, { signed: true });
      }
    });

    const events = await collect(run.events);
    unsub();

    expect(events.filter((e) => e.type === 'interaction_result')).toHaveLength(3);
    expect(events.at(-1)).toEqual({ type: 'done' });
  });
});

describe('5) 멀티 오케스트레이션 · 병렬 실행 · Task 제어', () => {
  it('DAG 모드로 병렬 서브에이전트를 실행하고 선행 결과를 종합한다', async () => {
    const profiles = createSampleProfileRegistry();
    const contextManager = createSampleContextManager();
    const allTools = createSampleTools();
    const router = createModelRouter({ initialSelection: { mode: 'byok', providerId: 'scripted', modelId: 'gemini-4-neon' } });
    for (const m of router.listModels()) router.registerModel({ ...m, providerId: 'scripted' });

    const provider = createDynamicScriptedProvider(({ profileId, sessionId }) => [
      { text: [`${profileId}:${sessionId.split(':').at(-1)} 완료`], delayMs: 25 },
      { usage: { input: 200, output: 100 } },
    ]);

    const runtime = createAgentRuntime({ providers: [provider], tools: allTools });
    const outcome = await runMission(
      { runtime, profiles, contextManager, router, allTools },
      {
        missionId: 'm-dag',
        mode: 'dag',
        orchestratorProfileId: 'orchestrator',
        goal: '종합 점검',
        subtasks: [
          { id: 'a', name: '조사 A', profileId: 'researcher', prompt: 'A 조사' },
          { id: 'b', name: '감사 B', profileId: 'architect', prompt: 'B 감사' },
          { id: 'c', name: '검증 C', profileId: 'verifier', prompt: 'C 검증', dependsOn: ['a', 'b'] },
        ],
        maxConcurrency: 2,
        limits: { rounds: 10, costUsd: 1.0 },
      },
    ).done;
    expect(outcome.state).toMatchObject({ status: 'done', spent: { rounds: 4, tokens: 1_200 } });
    expect(outcome.tasks).toHaveLength(4);
    expect(outcome.tasks.at(-1)?.result?.output).toContain('orchestrator');
  });

  it('모델이 실패하면 그 뒤를 하지 않고 다 됐다고 하지 않는다', async () => {
    const router = createModelRouter({ initialSelection: { mode: 'byok', providerId: 'scripted', modelId: 'gemini-4-neon' } });
    for (const m of router.listModels()) router.registerModel({ ...m, providerId: 'scripted' });
    const provider = createDynamicScriptedProvider(({ sessionId }) => {
      if (sessionId.endsWith(':a')) throw new Error('429 rate limit');
      return [{ text: ['됨'] }];
    });
    const { state } = await runMission(
      { runtime: createAgentRuntime({ providers: [provider] }), profiles: createSampleProfileRegistry(), contextManager: createSampleContextManager(), router },
      {
        missionId: 'm-fail',
        mode: 'parallel',
        orchestratorProfileId: 'orchestrator',
        goal: '점검',
        subtasks: [
          { id: 'a', name: 'A', profileId: 'researcher', prompt: 'A' },
          { id: 'b', name: 'B', profileId: 'architect', prompt: 'B' },
        ],
      },
    ).done;
    expect(state.status).toBe('partial');
    expect(state.steps.map(({ status, failure }) => [status, failure?.code])).toEqual([['failed', 'rate_limited'], ['done', undefined], ['blocked', 'blocked']]);
  });

  it('Graceful Stop과 Steer가 런타임에서 정상 동작한다', async () => {
    const provider = createScriptedProvider([
      { text: ['첫 턴'], delayMs: 10 },
      { usage: { input: 100, output: 50 } },
      { text: ['둘째 턴(정지되면 실행 안 됨)'], delayMs: 10 },
    ]);
    const runtime = createAgentRuntime({ providers: [provider] });
    const run = runtime.run({ providerId: 'scripted', sessionId: 'ctrl-1', prompt: 'start' });
    run.steer('표로 정리해줘', 'after');
    run.stop();
    const events = await collect(run.events);
    const fullText = events.filter((e) => e.type === 'text').map((e) => (e.type === 'text' ? e.delta : '')).join('');
    expect(fullText).toContain('표로 정리해줘');
    expect(fullText).not.toContain('둘째 턴');
    expect(run.state()).toBe('stopped');
  });
});
