import { createConversation, type AgentPort, type AgentUiEvent } from 'agent-ui';
import { AgentThread, AgentUiProvider, TaskPanel, type Suggestion } from 'agent-ui/react';
import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { Cpu, Layers, Play, PlugZap, RefreshCw, ShieldCheck, Sparkles, Square, XCircle } from 'lucide-react';
import { createPipeline } from 'pipeline';
import { useEffect, useMemo, useRef, useState } from 'react';
import { measureStages } from 'telemetry';
import { recordEvaluation } from 'telemetry/agent';
import {
  BUILTIN_INTERACTIONS,
  createAgentRuntime,
  createInteractionBridge,
  createInteractionRegistry,
  createModelRouter,
  createOrchestrator,
  createQuotaTracker,
  createSkillUpManager,
  createWorkerPoolExecutor,
  type BackendMode,
  type MissionHandle,
  type MissionProgress,
} from '../../src/index';
import { createAcpProvider, createMockAcpAgent } from '../../src/providers/acp/index';
import { createManagedProvider } from '../../src/providers/managed/index';
import { createDynamicScriptedProvider } from '../../src/providers/scripted/index';
import {
  cancelAcp,
  connectAcp,
  getAcpStatus,
  resetAcp,
  respondAcpPermission,
  setAcpConfig,
  streamAcpPrompt,
  type AcpPermissionView,
  type AcpStatusView,
} from '../acpClient';
import {
  createSampleContextManager,
  createSampleProfileRegistry,
  createSampleTools,
  SAMPLE_CONTEXT_ITEMS,
  SAMPLE_HISTORY,
} from '../fixtures';
import { createStudioTelemetry, StudioTelemetryPanel, toAgentUiEvent } from '../studio';
import { adviseSkillUp } from '../prompts';

const ACP_LIVE_SESSION_KEY = 'playground:live-acp';

const SUGGESTIONS: readonly Suggestion[] = [
  {
    title: 'ACP 본인 계정 테스트 (실제 agy acp)',
    description: '로컬 agy acp --stdio 서버에 연결해 실제 본인 계정으로 응답·도구 호출·권한 승인을 주고받습니다',
    prompt: '안녕! 지금 ACP 라이브 연결 테스트 중이야. 현재 모델명과 간단한 인사 한 줄만 답해 줘.',
  },
  {
    title: '전체 아키텍처 병렬 감사 (시뮬레이션)',
    description: 'Researcher + Architect 병렬 조사 → Verifier Mark/Evidence 검증 → 종합',
    prompt: 'agent-runtime 신규 스펙의 정합성과 캐시 효율을 병렬로 검증해 줘',
  },
];

function FullRuntimePlayground({ log }: { log: (message: string) => void }) {
  const studio = useMemo(() => createStudioTelemetry('agent-runtime.playground'), []);
  const profiles = useMemo(() => createSampleProfileRegistry(), []);
  const skillUp = useMemo(() => createSkillUpManager(profiles, { advise: adviseSkillUp }), [profiles]);
  const contextManager = useMemo(() => createSampleContextManager(), []);
  const interactionRegistry = useMemo(() => createInteractionRegistry(BUILTIN_INTERACTIONS), []);
  const interactionBridge = useMemo(() => createInteractionBridge(interactionRegistry), [interactionRegistry]);
  const allTools = useMemo(() => createSampleTools(), []);
  const router = useMemo(() => createModelRouter(), []);
  const quota = useMemo(
    () => createQuotaTracker({ limits: { maxTokens: 24_000, costUsd: 0.5, rounds: 20 }, lookupModel: (id) => router.getModel(id) }),
    [router],
  );
  const executor = useMemo(() => createWorkerPoolExecutor(3), []);

  const [backend, setBackend] = useState<BackendMode>('acp');
  const [acpLive, setAcpLive] = useState(true);
  const [acpStatus, setAcpStatus] = useState<AcpStatusView | null>(null);
  const [acpConnecting, setAcpConnecting] = useState(false);
  const [livePermissions, setLivePermissions] = useState<AcpPermissionView[]>([]);
  const [orchMode, setOrchMode] = useState<'dag' | 'parallel' | 'sequential'>('dag');
  const [contextBudget, setContextBudget] = useState(680);
  const [skillUpApplied, setSkillUpApplied] = useState(false);
  const [progress, setProgress] = useState<MissionProgress | null>(null);
  const [lastTraceId, setLastTraceId] = useState<string | null>(null);
  const [stageStates, setStageStates] = useState<{ name: string; state: string; detail?: string }[]>([]);
  const [running, setRunning] = useState(false);
  const [tick, setTick] = useState(0);

  const settingsRef = useRef({ backend, acpLive, orchMode, contextBudget, skillUpApplied });
  settingsRef.current = { backend, acpLive, orchMode, contextBudget, skillUpApplied };
  const handleRef = useRef<MissionHandle | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);

  useEffect(() => interactionBridge.subscribe(() => setTick((t) => t + 1)), [interactionBridge]);
  useEffect(() => () => void studio.telemetry.dispose(), [studio]);
  useEffect(() => {
    void getAcpStatus().then(setAcpStatus).catch(() => undefined);
  }, []);
  void tick;

  const handleConnectAcp = async () => {
    setAcpConnecting(true);
    try {
      const status = await connectAcp({ sessionKey: ACP_LIVE_SESSION_KEY });
      setAcpStatus(status);
      log(`실제 agy acp 연결 완료: ${status.agentInfo?.name ?? 'ACP'} (${status.tier?.name ?? 'local'})`);
    } catch (err) {
      log(`agy acp 연결 실패: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setAcpConnecting(false);
    }
  };

  const conversation = useMemo(() => {
    const port: AgentPort = {
      run(userPrompt) {
        const queue: AgentUiEvent[] = [];
        let wake: (() => void) | null = null;
        let closed = false;

        const push = (ev: AgentUiEvent) => {
          queue.push(ev);
          const w = wake;
          wake = null;
          w?.();
        };
        const finish = () => {
          closed = true;
          const w = wake;
          wake = null;
          w?.();
        };

        const runLiveAcpAsync = async () => {
          setRunning(true);
          const abort = new AbortController();
          liveAbortRef.current = abort;
          const stageLog: { name: string; state: string; detail?: string }[] = [
            { name: 'acp-bridge', state: 'running', detail: 'agy acp --stdio 연결 중' },
          ];
          setStageStates([...stageLog]);

          await studio.agent.agent({ name: 'acp-live-session', id: 'agy-acp', conversationId: ACP_LIVE_SESSION_KEY }, async (rootSpan) => {
            setLastTraceId(rootSpan.traceId);
            const activeModel = acpStatus?.configOptions.find((c) => c.id === 'model')?.currentValue;
            const activeMode = acpStatus?.configOptions.find((c) => c.id === 'mode')?.currentValue;

            try {
              await streamAcpPrompt(
                {
                  sessionKey: ACP_LIVE_SESSION_KEY,
                  prompt: userPrompt,
                  model: activeModel,
                  mode: activeMode,
                },
                (ev) => {
                  switch (ev.type) {
                    case 'session':
                      stageLog[0] = { name: 'acp-bridge', state: 'done', detail: `session ${ev.sessionId.slice(0, 8)}` };
                      setStageStates([...stageLog]);
                      void getAcpStatus().then(setAcpStatus).catch(() => undefined);
                      break;
                    case 'thought':
                      push({ type: 'reasoning', delta: ev.delta });
                      break;
                    case 'text':
                      push({ type: 'text', delta: ev.delta });
                      break;
                    case 'tool_call':
                      push({ type: 'tool_call', callId: ev.callId, name: ev.name, input: ev.input });
                      studio.agent.tool({ name: ev.name, callId: ev.callId, parent: rootSpan }, () => undefined);
                      break;
                    case 'tool_result':
                      push({ type: 'tool_result', callId: ev.callId, name: ev.name, result: ev.result });
                      break;
                    case 'permission_request':
                      setLivePermissions((prev) => [...prev, ev.request]);
                      log(`ACP 권한 요청: ${ev.request.title}`);
                      break;
                    case 'usage':
                      quota.recordUsage({ input: ev.input, output: ev.output, cached: ev.cached }, ev.model);
                      studio.agent.model({ provider: 'agy-acp', model: ev.model, parent: rootSpan }, (m) => {
                        m.firstChunk();
                        m.usage({ input: ev.input, output: ev.output, cached: ev.cached, reasoning: ev.reasoning });
                        m.finish('stop');
                      });
                      break;
                    case 'done':
                      push({ type: 'done' });
                      break;
                    case 'error':
                      push({ type: 'error', code: ev.code, message: ev.message });
                      break;
                  }
                },
                abort.signal,
              );
            } catch (err) {
              if (abort.signal.aborted) {
                push({ type: 'error', code: 'cancelled', message: '사용자가 취소했습니다' });
              } else {
                push({ type: 'error', code: 'acp_error', message: err instanceof Error ? err.message : String(err) });
              }
            } finally {
              liveAbortRef.current = null;
              setLivePermissions([]);
              setRunning(false);
              finish();
              setTick((t) => t + 1);
            }
          });
        };

        const runMissionAsync = async () => {
          const cfg = settingsRef.current;
          // ACP 본인 계정 테스트 카드를 누르거나 ACP 라이브 모드이면 실제 로컬 `agy acp --stdio` 실행
          const isAcpPrompt = userPrompt.includes('ACP 라이브') || userPrompt.includes('ACP 연결');
          if ((cfg.backend === 'acp' || isAcpPrompt) && cfg.acpLive) {
            if (cfg.backend !== 'acp') setBackend('acp');
            await runLiveAcpAsync();
            return;
          }

          setRunning(true);
          const providerId = cfg.backend === 'acp' ? 'acp' : cfg.backend === 'managed' ? 'managed' : 'google-adk';
          const modelId =
            cfg.backend === 'acp'
              ? 'acp/antigravity-default'
              : cfg.backend === 'managed'
                ? 'managed/gemini-4-neon'
                : 'gemini-4-neon';

          router.setSelection({ mode: cfg.backend, providerId, modelId });
          quota.setMode(cfg.backend);

          // 1) packages/pipeline 거버넌스 통과 + telemetry measureStages 계측
          const stageLog: { name: string; state: string; detail?: string }[] = [];
          const stages = measureStages(studio.telemetry);
          const governance = createPipeline<{ backend: BackendMode; prompt: string }, { allowed: boolean }>({
            name: 'runtime.mission',
            required: ['auth', 'quota'],
            stages: [
              {
                name: 'auth',
                run: () => {
                  stageLog.push({ name: 'auth', state: 'done', detail: `${cfg.backend.toUpperCase()} 인증 통과` });
                  setStageStates([...stageLog]);
                },
              },
              {
                name: 'quota',
                wrap: async (_c, next) => {
                  if (quota.snapshot().status === 'exceeded') {
                    stageLog.push({ name: 'quota', state: 'denied', detail: '잔여 할당량 소진' });
                    setStageStates([...stageLog]);
                    throw new Error('잔여 할당량이 소진되었습니다');
                  }
                  const out = await next();
                  stageLog.push({ name: 'quota', state: 'done', detail: `잔여 ${quota.snapshot().remainingTokens ?? '∞'} tok` });
                  setStageStates([...stageLog]);
                  return out;
                },
              },
            ],
            handle: () => ({ allowed: true }),
          });
          governance.around(stages.around);

          await studio.agent.agent({ name: 'main-orchestrator', id: 'orchestrator', conversationId: 'playground' }, async (rootSpan) => {
            setLastTraceId(rootSpan.traceId);

            const govOutcome = await governance.run({ backend: cfg.backend, prompt: userPrompt }, { origin: rootSpan });
            if (govOutcome.status !== 'done') {
              push({ type: 'error', code: 'quota_exceeded', message: '거버넌스 파이프라인에서 차단되었습니다' });
              finish();
              setRunning(false);
              return;
            }

            const acpProvider = createAcpProvider({
              id: 'acp',
              connect: () =>
                createMockAcpAgent({
                  name: 'Antigravity ACP (Mock)',
                  thought: 'Mock ACP 프로토콜(initialize → session/new → session/prompt)로 분석을 수행 중...',
                  chunks: ['### Mock ACP 분석 결과\n', '- 인프로세스 Mock ACP 세션으로 요청을 처리했습니다.\n'],
                  delayMs: 80,
                }),
            });

            const managedProvider = createManagedProvider({
              id: 'managed',
              defaultModel: 'managed/gemini-4-neon',
              onQuotaUpdate: (q) => quota.applyRemoteQuota(q),
              invoke: async ({ model, prompt }) => {
                await new Promise((r) => setTimeout(r, 150));
                return {
                  thought: `회사 Managed API(${model}) 게이트웨이 검증 통과`,
                  chunks: [`### Managed API (${model})\n`, `- 요청: ${prompt.slice(0, 48)}\n`, '- 서버 할당량과 과금 집계가 동기화되었습니다.\n'],
                  usage: { input: 540, output: 280, cached: 220 },
                  quota: { remainingTokens: Math.max(0, (quota.snapshot().remainingTokens ?? 24_000) - 820) },
                };
              },
            });

            const byokSim = createDynamicScriptedProvider(({ profileId, sessionId }) => {
              if (sessionId.includes('sub-verify')) {
                return [
                  { thought: ['수집된 근거를 교차 검증하고 사용자 확인이 필요한 위치를 Mark로 짚습니다.'], delayMs: 80 },
                  {
                    interaction: {
                      kind: 'evidence',
                      payload: {
                        claimId: 'EV-PG-1',
                        claim: 'Stable Prefix 프롬프트 캐시 비율과 병렬 워커 격리가 정상 작동함',
                        sourceUri: 'packages/agent-runtime/src/context/cachePlanner.ts',
                        excerpt: 'estimatedCacheRatio = stablePrefixTokens / total',
                        confidence: 0.96,
                      },
                    },
                  },
                  {
                    interaction: {
                      kind: 'mark',
                      payload: {
                        uri: 'docs/runtime-spec.md',
                        range: 'L12-L24',
                        label: '병렬 워커 상한을 5명으로 확정하고 최종 종합 보고서를 생성할까요?',
                        severity: 'question',
                      },
                    },
                  },
                  { text: ['**Verifier 검증 완료**: Mark 응답과 Evidence(#EV-PG-1)를 반영했습니다.\n'], delayMs: 70 },
                  { usage: { input: 580, output: 240, cached: 300 }, model: 'gemini-4-hydrogen' },
                ];
              }
              if (sessionId.includes('__synthesis__')) {
                return [
                  { thought: ['3개 전문 서브에이전트 결과와 Mark/Evidence를 하나로 종합 중...'], delayMs: 80 },
                  {
                    text: [
                      '### 오케스트레이터 최종 종합 보고서\n\n',
                      '| 영역 | 담당 프로파일 | 상태 |\n|---|---|---|\n',
                      `| 자료 조사 | researcher (${cfg.skillUpApplied ? 'v2 Skill-up' : 'v1'}) | 완료 |\n`,
                      '| 구조 감사 | architect | 완료 |\n',
                      '| 근거 · Mark 검증 | verifier | 완료 |\n\n',
                      '> 모든 결과는 우측 `TaskPanel`과 **Telemetry TraceView** 탭에서 워터폴로 확인할 수 있습니다.',
                    ],
                    delayMs: 60,
                  },
                  { usage: { input: 1_100, output: 440, cached: 540 }, model: 'gemini-4-carbon' },
                ];
              }
              return [
                { thought: [`[${profileId}] 프로파일 규칙·스킬·MCP 도구 스코프로 병렬 분석 시작`], delayMs: 110 },
                { call: { name: 'read_doc', input: { uri: `workspace/${profileId}.md` } } },
                { text: [`- **[${profileId}]** 분석 완료 (Skill-up ${cfg.skillUpApplied ? 'v2' : 'v1'})\n`], delayMs: 90 },
                { usage: { input: 640, output: 280, cached: 260 }, model: 'gemini-helium' },
              ];
            }, 'google-adk');

            const directApiSim = createDynamicScriptedProvider(
              ({ profileId }) => [
                { thought: [`[direct-api:${profileId}] 오픈웨이트 모델(Gemma 4)로 분석 중...`], delayMs: 100 },
                { text: [`- **[${profileId} · Direct API]** 분석 완료\n`], delayMs: 80 },
                { usage: { input: 480, output: 210, cached: 120 }, model: 'gemma-4-31b-it' },
              ],
              'direct-api',
            );

            const runtime = createAgentRuntime({
              providers: [acpProvider, managedProvider, byokSim, directApiSim],
              tools: allTools,
              approve: async () => true,
              quota,
              observer: {
                onToolCall: ({ name, callId, durationMs }) => {
                  studio.agent.tool({ name, callId, parent: rootSpan, attributes: { duration_ms: durationMs } }, () => undefined);
                },
                onUsage: ({ model, usage }) => {
                  studio.agent.model({ provider: providerId, model: model ?? modelId, parent: rootSpan }, (m) => {
                    m.firstChunk();
                    m.usage(usage);
                    m.finish('stop');
                  });
                },
              },
            });

            const orchestrator = createOrchestrator({
              runtime,
              profiles,
              contextManager,
              router,
              quota,
              interactions: interactionBridge,
              allTools,
              executor,
            });

            const mission = orchestrator.runMission(
              {
                missionId: `pg-${Date.now()}`,
                mode: cfg.orchMode,
                orchestratorProfileId: 'orchestrator',
                goal: userPrompt,
                subtasks: [
                  { id: 'sub-research', name: '자료 조사 (Researcher)', profileId: 'researcher', prompt: `${userPrompt} — 자료·PDF 근거 추출` },
                  { id: 'sub-arch', name: '구조 감사 (Architect)', profileId: 'architect', prompt: `${userPrompt} — 패키지 경계 및 계약 감사` },
                  { id: 'sub-verify', name: '근거 · Mark 검증 (Verifier)', profileId: 'verifier', prompt: `${userPrompt} — 교차 검증 및 Mark 확인`, dependsOn: ['sub-research', 'sub-arch'] },
                ],
                sharedContext: SAMPLE_CONTEXT_ITEMS,
                history: SAMPLE_HISTORY,
                budget: { maxTokens: cfg.contextBudget, reserveOutputTokens: 140 },
                maxConcurrency: 3,
                limits: { minutes: 10, rounds: 20, costUsd: 0.5 },
              },
              (snap) => setProgress(snap),
            );
            handleRef.current = mission;

            let cursor = 0;
            const drain = () => {
              const snap = mission.snapshot();
              while (cursor < snap.events.length) {
                const entry = snap.events[cursor++]!;
                if (entry.event.type === 'done' && entry.agentId !== '__synthesis__') continue;
                const mapped = toAgentUiEvent(entry.event);
                if (mapped && mapped.type !== 'done') push(mapped);
              }
            };
            const poll = setInterval(drain, 40);
            const final = await mission.done;
            clearInterval(poll);
            drain();

            recordEvaluation(rootSpan, { name: 'evidence_coverage', score: cfg.skillUpApplied ? 0.96 : 0.84, round: 1 });
            setProgress(final);
            handleRef.current = null;
            setRunning(false);
            push(final.state === 'cancelled' ? { type: 'error', code: 'cancelled', message: '사용자가 취소했습니다' } : { type: 'done' });
            finish();
            setTick((t) => t + 1);
          });
        };

        void runMissionAsync();

        return {
          events: (async function* () {
            while (!closed || queue.length > 0) {
              if (queue.length > 0) {
                yield queue.shift()!;
                continue;
              }
              await new Promise<void>((resolve) => {
                wake = resolve;
              });
            }
          })(),
          cancel: () => {
            if (liveAbortRef.current) {
              void cancelAcp(ACP_LIVE_SESSION_KEY);
              liveAbortRef.current.abort();
            } else {
              handleRef.current?.cancel();
            }
          },
        };
      },
      async steer(draft) {
        handleRef.current?.steer(draft.text, 'after');
        log(`실행 중 Steer 주입: ${draft.text}`);
      },
    };
    return createConversation(port);
  }, [acpStatus, allTools, contextManager, executor, interactionBridge, log, profiles, quota, router, studio]);

  const pending = interactionBridge.pending();
  const snap = quota.snapshot();
  const firstPack = progress?.results[0]?.contextPack;
  const quotaPct = Math.min(100, Math.round((snap.usedTokens / 24_000) * 100));
  const modelCfg = acpStatus?.configOptions.find((c) => c.id === 'model');
  const thoughtCfg = acpStatus?.configOptions.find((c) => c.id === 'thought_level');
  const modeCfg = acpStatus?.configOptions.find((c) => c.id === 'mode');

  return (
    <div className="ar-stack">
      <Card variant="panel">
        <Card.Header>
          <div className="ar-head">
            <Card.Title className="ar-title-icon">
              <Cpu size={16} /> 종합 Runtime Studio (실제 agy acp · agent-ui · telemetry · pipeline 통합)
            </Card.Title>
            <div className="db-row">
              {acpStatus?.connected && (
                <Badge variant="success">
                  {acpStatus.agentInfo?.name ?? 'agy acp'} {acpStatus.tier ? `· ${acpStatus.tier.name}` : ''}
                </Badge>
              )}
              <Badge variant={progress?.state === 'done' ? 'success' : running ? 'accent' : progress?.state === 'cancelled' ? 'danger' : 'neutral'}>
                {running ? '실행 중' : progress?.state ?? '대기'}
              </Badge>
              <Badge variant={snap.status === 'ok' ? 'success' : snap.status === 'warning' ? 'warning' : 'danger'}>
                잔여 {snap.remainingTokens ?? '∞'} tok
              </Badge>
            </div>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="ar-stack">
            <div className="db-row">
              <select className="ar-select" value={backend} disabled={running} onChange={(e) => setBackend(e.target.value as BackendMode)}>
                <option value="acp">① ACP (본인 계정 · 실제 agy acp 라이브)</option>
                <option value="byok">② BYOK (시뮬레이션 · 병렬 DAG + Mark/Evidence)</option>
                <option value="managed">③ 회사 Managed API (시뮬레이션 · 서버 할당량)</option>
              </select>

              {backend === 'acp' ? (
                <>
                  <label className="ar-muted">
                    <input type="checkbox" checked={acpLive} disabled={running} onChange={(e) => setAcpLive(e.target.checked)} /> 실제 <code>agy acp --stdio</code> 사용
                  </label>
                  <Button size="xs" variant="outline" disabled={running || acpConnecting || !acpLive} onClick={() => void handleConnectAcp()}>
                    <PlugZap size={12} /> {acpConnecting ? '연결 중…' : acpStatus?.connected ? '연결 확인됨' : 'agy acp 미리 연결'}
                  </Button>
                  {acpStatus?.connected && (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={running}
                      onClick={async () => {
                        const s = await resetAcp(ACP_LIVE_SESSION_KEY);
                        setAcpStatus(s);
                        log('agy acp 새 세션 생성 완료');
                      }}
                    >
                      <RefreshCw size={12} /> 새 ACP 세션
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <select className="ar-select" value={orchMode} disabled={running} onChange={(e) => setOrchMode(e.target.value as 'dag' | 'parallel' | 'sequential')}>
                    <option value="dag">DAG (2 병렬 → Mark/Evidence 검증 → 종합)</option>
                    <option value="parallel">Parallel (전원 동시 실행 → 종합)</option>
                    <option value="sequential">Sequential (순차 체인 → 종합)</option>
                  </select>
                  <label className="ar-muted">
                    Context 예산 ({contextBudget} tok)
                    <input type="range" min={320} max={1400} step={60} value={contextBudget} disabled={running} onChange={(e) => setContextBudget(Number(e.target.value))} />
                  </label>
                  <Button
                    size="xs"
                    variant={skillUpApplied ? 'outline' : 'ghost'}
                    disabled={skillUpApplied || running}
                    onClick={() => {
                      skillUp.applyPatch({
                        id: 'pg-skillup',
                        profileId: 'researcher',
                        reason: '근거 인용 강화 + 고속 모델 전환',
                        preferredModel: 'gemini-4-hydrogen',
                        systemPromptAppend: '모든 발췌에 파일 경로와 신뢰도를 명시한다.',
                      });
                      setSkillUpApplied(true);
                      log('Researcher 프로파일 Skill-up v2 적용');
                    }}
                  >
                    <Sparkles size={13} /> {skillUpApplied ? 'Skill-up v2 적용됨' : 'Skill-up 적용'}
                  </Button>
                </>
              )}
            </div>

            {backend === 'acp' && acpLive && acpStatus?.connected && (
              <div className="db-row">
                {modelCfg && (
                  <select
                    className="ar-select"
                    value={modelCfg.currentValue}
                    disabled={running}
                    onChange={async (e) => {
                      const next = await setAcpConfig(ACP_LIVE_SESSION_KEY, 'model', e.target.value);
                      setAcpStatus(next);
                      log(`agy acp 모델 변경 → ${e.target.value}`);
                    }}
                  >
                    {modelCfg.options.map((o) => (
                      <option key={o.value} value={o.value}>{o.name}</option>
                    ))}
                  </select>
                )}
                {thoughtCfg && (
                  <select
                    className="ar-select"
                    value={thoughtCfg.currentValue}
                    disabled={running}
                    onChange={async (e) => {
                      const next = await setAcpConfig(ACP_LIVE_SESSION_KEY, 'thought_level', e.target.value);
                      setAcpStatus(next);
                      log(`agy acp 사고 깊이 → ${e.target.value}`);
                    }}
                  >
                    {thoughtCfg.options.map((o) => (
                      <option key={o.value} value={o.value}>Thinking: {o.name}</option>
                    ))}
                  </select>
                )}
                {modeCfg && (
                  <select
                    className="ar-select"
                    value={modeCfg.currentValue}
                    disabled={running}
                    onChange={async (e) => {
                      const next = await setAcpConfig(ACP_LIVE_SESSION_KEY, 'mode', e.target.value);
                      setAcpStatus(next);
                      log(`agy acp 권한 모드 → ${e.target.value}`);
                    }}
                  >
                    {modeCfg.options.map((o) => (
                      <option key={o.value} value={o.value}>Mode: {o.name}</option>
                    ))}
                  </select>
                )}
                <span className="ar-muted">cwd: <code>{acpStatus.cwd}</code></span>
              </div>
            )}

            <div className="db-row">
              <Button
                size="sm"
                variant="primary"
                disabled={running}
                onClick={() => void conversation.send(backend === 'acp' && acpLive ? SUGGESTIONS[0]!.prompt : SUGGESTIONS[1]!.prompt)}
              >
                <Play size={13} /> {backend === 'acp' && acpLive ? '실제 agy acp 테스트 전송' : '종합 미션 실행'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!running}
                onClick={() => {
                  if (liveAbortRef.current) {
                    void cancelAcp(ACP_LIVE_SESSION_KEY);
                    liveAbortRef.current.abort();
                    log('agy acp 취소 요청');
                  } else {
                    handleRef.current?.stop();
                    log('Graceful Stop 요청');
                  }
                }}
              >
                <Square size={13} /> 정지 (Stop)
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!running}
                onClick={() => {
                  if (liveAbortRef.current) {
                    void cancelAcp(ACP_LIVE_SESSION_KEY);
                    liveAbortRef.current.abort();
                  } else {
                    handleRef.current?.cancel();
                  }
                  log('강제 취소 (Cancel)');
                }}
              >
                <XCircle size={13} /> 강제 취소
              </Button>
            </div>
          </div>
        </Card.Content>
      </Card>

      {livePermissions.length > 0 && (
        <div className="ar-stack">
          {livePermissions.map((req) => (
            <div key={req.requestId} className="ar-lane" data-state="waiting_approval" role="alert">
              <div className="ar-head">
                <strong>실제 agy acp 권한 요청: {req.title}</strong>
                <Badge variant="warning">승인 대기</Badge>
              </div>
              <pre className="db-pre">{JSON.stringify(req.input, null, 2)}</pre>
              <div className="db-row">
                {req.options.map((opt) => (
                  <Button
                    key={opt.optionId}
                    size="sm"
                    variant={opt.kind.startsWith('allow') ? 'primary' : 'outline'}
                    onClick={async () => {
                      await respondAcpPermission(req.requestId, opt.optionId);
                      setLivePermissions((prev) => prev.filter((p) => p.requestId !== req.requestId));
                      log(`ACP 권한 응답: ${opt.name}`);
                    }}
                  >
                    {opt.name}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await respondAcpPermission(req.requestId, null);
                    setLivePermissions((prev) => prev.filter((p) => p.requestId !== req.requestId));
                    log('ACP 권한 취소');
                  }}
                >
                  취소
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {pending.length > 0 && (
        <div className="ar-stack">
          {pending.map((req) => (
            <div key={req.requestId} className="ar-lane" data-state="waiting_interaction" role="alert">
              <div className="ar-head">
                <strong>라이브 인터랙션 요청: {req.title} ({req.kind})</strong>
                <Badge variant="warning">에이전트 대기 중</Badge>
              </div>
              <pre className="db-pre">{JSON.stringify(req.payload, null, 2)}</pre>
              <div className="db-row">
                <Button size="sm" variant="primary" onClick={() => { interactionBridge.respond(req.requestId, { action: 'accept', comment: '확정 진행' }); log('Mark: 수락'); }}>
                  수락하고 계속 진행
                </Button>
                <Button size="sm" variant="outline" onClick={() => { interactionBridge.respond(req.requestId, { action: 'revise', comment: '한도 보수 조정' }); log('Mark: 수정 요청'); }}>
                  수정 지시 후 진행
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Tabs.Root defaultValue="chat">
        <Tabs.List variant="line">
          <Tabs.Tab value="chat">실시간 대화 (agent-ui)</Tabs.Tab>
          <Tabs.Tab value="orchestration">오케스트레이션 · 워커 풀 ({progress?.scheduled.length ?? 0})</Tabs.Tab>
          <Tabs.Tab value="telemetry">Telemetry (TraceView · Summary)</Tabs.Tab>
          <Tabs.Tab value="context">Context · Pipeline · Quota</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="chat">
          <div className="ar-chat-shell">
            <AgentUiProvider conversation={conversation} language="ko" suggestions={SUGGESTIONS}>
              <AgentThread placeholder={backend === 'acp' && acpLive ? '실제 본인 계정 agy acp에게 직접 질문해 보세요…' : undefined} />
              <TaskPanel />
            </AgentUiProvider>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="orchestration">
          <div className="ar-stack">
            <div className="ar-grid">
              {executor.slots().map((slot) => (
                <div key={slot.workerId} className="ar-lane" data-state={slot.busy ? 'running' : undefined}>
                  <div className="ar-head">
                    <strong>{slot.workerId}</strong>
                    <Badge variant={slot.busy ? 'accent' : 'neutral'}>{slot.busy ? '실행 중' : '유휴'}</Badge>
                  </div>
                  <div className="ar-muted">작업: {slot.currentTaskId ?? '-'} · 누적 완료 {slot.completedCount}건</div>
                </div>
              ))}
            </div>
            <div className="ar-grid">
              {(progress?.scheduled ?? []).map((task) => {
                const res = progress?.results.find((r) => r.id === task.id) ?? (task.id === '__synthesis__' ? progress?.synthesis : undefined);
                return (
                  <div key={task.id} className="ar-lane" data-state={task.state}>
                    <div className="ar-head">
                      <strong>{task.name}</strong>
                      <Badge variant={task.state === 'done' ? 'success' : task.state === 'running' ? 'accent' : task.state === 'cancelled' ? 'danger' : 'neutral'}>
                        {task.state}
                      </Badge>
                    </div>
                    <div className="ar-muted">{task.profileId} · {task.workerId ?? 'queue'}{res ? ` · ${res.modelId} · ${res.durationMs}ms` : ''}</div>
                    {task.state === 'running' && task.id !== '__synthesis__' && (
                      <Button size="xs" variant="outline" onClick={() => handleRef.current?.cancelSubagent(task.id)}>이 서브에이전트만 취소</Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="telemetry">
          <StudioTelemetryPanel memory={studio.memory} lastTraceId={lastTraceId} />
        </Tabs.Panel>

        <Tabs.Panel value="context">
          <div className="ar-stack">
            <Card variant="outlined">
              <Card.Header>
                <Card.Title className="ar-title-icon"><ShieldCheck size={15} /> Pipeline 거버넌스 & 할당량</Card.Title>
              </Card.Header>
              <Card.Content>
                <div className="ar-stack">
                  <ol className="ar-stages">
                    {(stageStates.length > 0 ? stageStates : [{ name: 'auth', state: 'idle' }, { name: 'quota', state: 'idle' }]).map((s) => (
                      <li key={s.name} data-state={s.state}>
                        <strong>{s.name}</strong>
                        <span className="ar-muted">{s.detail ?? s.state}</span>
                      </li>
                    ))}
                  </ol>
                  <Progress.Root value={quotaPct}>
                    <div className="ar-head">
                      <Progress.Label>할당량 사용률 ({snap.usedTokens} / 24,000 tok · ${snap.usedCostUsd})</Progress.Label>
                      <Progress.Value />
                    </div>
                    <Progress.Track><Progress.Indicator /></Progress.Track>
                  </Progress.Root>
                </div>
              </Card.Content>
            </Card>

            <Card variant="outlined">
              <Card.Header>
                <Card.Title className="ar-title-icon"><Layers size={15} /> 조립된 ContextPack 요약</Card.Title>
              </Card.Header>
              <Card.Content>
                <dl className="ar-metrics">
                  <div><dt>사용 / 예산</dt><dd>{firstPack ? `${firstPack.totalTokens} / ${firstPack.budgetTokens}` : '-'}</dd></div>
                  <div><dt>Stable Prefix 캐시율</dt><dd>{firstPack ? `${Math.round(firstPack.cachePlan.estimatedCacheRatio * 100)}%` : '-'}</dd></div>
                  <div><dt>압축된 과거 턴</dt><dd>{firstPack ? `${firstPack.compactedHistoryCount}턴` : '-'}</dd></div>
                  <div><dt>제외 항목</dt><dd>{firstPack ? `${firstPack.droppedIds.length}개` : '-'}</dd></div>
                </dl>
              </Card.Content>
            </Card>
          </div>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '종합 Playground',
  order: 1,
  title: '★ Full Runtime Studio',
  badge: 'live agy acp',
  exportPath: 'agent-runtime',
  description: '실제 로컬 agy acp --stdio 서버와의 실시간 대화·도구 호출·권한 승인·모델 전환 및 agent-ui, telemetry(TraceView), pipeline 거버넌스를 통합 검증합니다.',
  spec: [
    { name: 'agyAcpBridge + streamAcpPrompt', type: 'dev/agyAcpBridge.ts', description: 'Vite Node 미들웨어에서 agy acp --stdio 를 실행해 브라우저로 SSE 스트리밍한다' },
    { name: 'createOrchestrator + AgentThread', type: 'agent-runtime + agent-ui', description: '멀티 오케스트레이션 · OpenTelemetry 트레이스 · 실시간 대화 UI 통합' },
  ],
  render: (log) => <FullRuntimePlayground log={log} />,
} satisfies BookPage;
