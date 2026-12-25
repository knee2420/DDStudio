import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import { createPipeline } from 'pipeline';
import { useEffect, useMemo, useState } from 'react';
import { measureStages } from 'telemetry';
import {
  createAgentRuntime,
  createModelRouter,
  createQuotaTracker,
  type AgentEvent,
  type BackendMode,
} from '../../src/index';
import { createAcpProvider, createMockAcpAgent } from '../../src/providers/acp/index';
import { createDirectApiProvider } from '../../src/providers/direct-api/index';
import { createManagedProvider } from '../../src/providers/managed/index';
import { createStudioTelemetry, StudioTelemetryPanel } from '../studio';

interface StageView {
  name: string;
  kind: 'run' | 'wrap';
  state: 'idle' | 'running' | 'done' | 'denied' | 'failed';
  detail?: string;
}

function BackendQuotaDemo({ log }: { log: (message: string) => void }) {
  const studio = useMemo(() => createStudioTelemetry('agent-runtime.backend'), []);
  const router = useMemo(() => createModelRouter(), []);
  const quota = useMemo(
    () =>
      createQuotaTracker({
        mode: 'acp',
        limits: { maxTokens: 4_000, costUsd: 0.02, rounds: 5 },
        lookupModel: (id) => router.getModel(id),
      }),
    [router],
  );

  const [mode, setMode] = useState<BackendMode>('acp');
  const [selectedModel, setSelectedModel] = useState('acp/antigravity-default');
  const [signedIn, setSignedIn] = useState(true);
  const [simulate429, setSimulate429] = useState(false);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [routeLog, setRouteLog] = useState('');
  const [denialMsg, setDenialMsg] = useState<string | null>(null);
  const [lastTraceId, setLastTraceId] = useState<string | null>(null);
  const [stageViews, setStageViews] = useState<StageView[]>([
    { name: 'auth', kind: 'run', state: 'idle' },
    { name: 'entitlement', kind: 'run', state: 'idle' },
    { name: 'quota', kind: 'wrap', state: 'idle' },
    { name: 'route + invoke', kind: 'run', state: 'idle' },
  ]);
  const [tick, setTick] = useState(0);

  useEffect(() => () => void studio.telemetry.dispose(), [studio]);
  void tick;

  const modelsForMode = router.listModels({ backend: mode });
  const snap = quota.snapshot();

  const updateStage = (name: string, patch: Partial<StageView>) => {
    setStageViews((prev) => prev.map((s) => (s.name === name ? { ...s, ...patch } : s)));
  };

  const selectMode = (nextMode: BackendMode) => {
    setMode(nextMode);
    quota.setMode(nextMode);
    const first = router.listModels({ backend: nextMode })[0];
    if (first) {
      setSelectedModel(first.id);
      router.setSelection({
        mode: nextMode,
        providerId: first.providerId,
        modelId: first.id,
        fallbackChain: [
          { providerId: 'direct-api', modelId: 'gemma-4-31b-it' },
          { providerId: 'managed', modelId: 'managed/gemini-4-hydrogen' },
        ],
      });
    }
    log(`백엔드 전환: ${nextMode.toUpperCase()}`);
    setTick((t) => t + 1);
  };

  const selectModel = (modelId: string) => {
    const spec = router.getModel(modelId);
    if (!spec) return;
    setSelectedModel(modelId);
    router.setSelection({
      mode: spec.backend,
      providerId: spec.providerId,
      modelId: spec.id,
      fallbackChain: [
        { providerId: 'direct-api', modelId: 'gemma-4-31b-it' },
        { providerId: 'managed', modelId: 'managed/gemini-4-hydrogen' },
      ],
    });
    log(`모델 Hot-switch: ${spec.label}`);
    setTick((t) => t + 1);
  };

  const runCall = async () => {
    setRunning(true);
    setEvents([]);
    setDenialMsg(null);
    setStageViews([
      { name: 'auth', kind: 'run', state: 'idle' },
      { name: 'entitlement', kind: 'run', state: 'idle' },
      { name: 'quota', kind: 'wrap', state: 'idle' },
      { name: 'route + invoke', kind: 'run', state: 'idle' },
    ]);

    const stages = measureStages(studio.telemetry);

    const pipeline = createPipeline<{ mode: BackendMode; modelId: string }, AgentEvent[]>({
      name: 'backend.invoke',
      required: ['auth', 'entitlement', 'quota'],
      stages: [
        {
          name: 'auth',
          run: (_ctx, { deny }) => {
            updateStage('auth', { state: 'running' });
            if (!signedIn) {
              updateStage('auth', { state: 'denied', detail: '미인증 상태' });
              deny({ code: 'auth.required', message: `${mode.toUpperCase()} 계정/API 키 인증이 필요합니다.` });
            }
            updateStage('auth', { state: 'done', detail: `${mode.toUpperCase()} 인증 확인` });
          },
        },
        {
          name: 'entitlement',
          run: (_ctx, { deny }) => {
            updateStage('entitlement', { state: 'running' });
            if (quota.snapshot().status === 'exceeded') {
              updateStage('entitlement', { state: 'denied', detail: '할당량 소진' });
              deny({ code: 'quota.exceeded', message: '남은 할당량이 0입니다. 할당량을 초기화하거나 다른 백엔드로 전환하세요.' });
            }
            updateStage('entitlement', { state: 'done', detail: '플랜 · 모델 허용' });
          },
        },
        {
          name: 'quota',
          wrap: async (_ctx, next) => {
            updateStage('quota', { state: 'running', detail: '예산 예약 중' });
            const out = await next();
            const after = quota.snapshot();
            updateStage('quota', { state: 'done', detail: `정산 완료 (잔여 ${after.remainingTokens ?? '∞'})` });
            return out;
          },
        },
      ],
      handle: async () => {
        updateStage('route + invoke', { state: 'running' });
        const acpProvider = createAcpProvider({
          id: 'acp',
          connect: () =>
            createMockAcpAgent({
              name: 'Antigravity ACP',
              thought: 'ACP 프로토콜(initialize → session/new → session/prompt) 실행 중...',
              chunks: ['[ACP 본인 계정 응답] ', '기존 연결된 에이전트 세션으로 작업을 마쳤습니다.'],
              delayMs: 70,
            }),
        });
        const directProvider = createDirectApiProvider({
          id: 'direct-api',
          baseUrl: 'https://api.example.local/v1',
          defaultModel: 'gemma-4-31b-it',
          onHeaders: (headers) => quota.applyRateLimitHeaders(headers),
          fetchImpl: async () =>
            simulate429
              ? new Response('429', { status: 429, headers: { 'x-ratelimit-remaining-requests': '0', 'retry-after': '15' } })
              : new Response(
                  JSON.stringify({ choices: [{ message: { content: `[BYOK · ${selectedModel}] 본인 API 키 응답` } }], usage: { prompt_tokens: 680, completion_tokens: 340 } }),
                  { status: 200, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining-requests': '58', 'x-ratelimit-remaining-tokens': '98000' } },
                ),
        });
        const byokGemini = createDirectApiProvider({
          id: 'google-adk',
          baseUrl: 'https://gemini.example.local/v1',
          defaultModel: selectedModel,
          onHeaders: (headers) => quota.applyRateLimitHeaders(headers),
          fetchImpl: async () =>
            simulate429
              ? new Response('429', { status: 429, headers: { 'x-ratelimit-remaining-requests': '0', 'retry-after': '10' } })
              : new Response(
                  JSON.stringify({ choices: [{ message: { content: `[BYOK Google ADK · ${selectedModel}] 본인 Gemini API 키 응답` } }], usage: { prompt_tokens: 850, completion_tokens: 410 } }),
                  { status: 200, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining-requests': '42', 'x-ratelimit-remaining-tokens': '180000' } },
                ),
        });
        const managedProvider = createManagedProvider({
          id: 'managed',
          defaultModel: 'managed/gemini-4-neon',
          onQuotaUpdate: (remote) => quota.applyRemoteQuota(remote),
          invoke: async ({ model }) => ({
            thought: '회사 게이트웨이 인증 · 플랜 검증 통과',
            chunks: [`[회사 Managed API · ${model}] `, '서버 할당량과 과금이 동기화되었습니다.'],
            usage: { input: 720, output: 380, cached: 300 },
            quota: { remainingTokens: Math.max(0, (quota.snapshot().remainingTokens ?? 4_000) - 1_100) },
          }),
        });

        const runtime = createAgentRuntime({ providers: [acpProvider, byokGemini, directProvider, managedProvider], quota });
        let attempt = 0;
        const collected: AgentEvent[] = [];
        while (attempt <= 2) {
          const route = router.resolve({ attempt });
          setRouteLog(`시도 #${attempt + 1}: ${route.providerId} / ${route.modelId}${route.usedFallback ? ' (Fallback 자동 전환!)' : ''}`);
          const run = runtime.run({ providerId: route.providerId, sessionId: `bk-${Date.now()}-${attempt}`, model: route.modelId, prompt: '연결 점검' });
          const turnEvents: AgentEvent[] = [];
          for await (const ev of run.events) {
            turnEvents.push(ev);
            collected.push(ev);
            setEvents([...collected]);
          }
          const last = turnEvents.at(-1);
          if (last?.type === 'error' && last.code === 'rate_limited' && attempt === 0) {
            log('429 감지 → Fallback 모델로 자동 전환');
            attempt += 1;
            setSimulate429(false);
            continue;
          }
          break;
        }
        updateStage('route + invoke', { state: 'done', detail: router.getSelection().modelId });
        return collected;
      },
    });
    pipeline.around(stages.around);

    await studio.telemetry.measure(`backend.${mode}`, async (m) => {
      setLastTraceId(m.traceId);
      const outcome = await pipeline.run({ mode, modelId: selectedModel }, { origin: m });
      if (outcome.status === 'denied') {
        setDenialMsg(`[${outcome.denial.code}] ${outcome.denial.message}`);
        log(`거버넌스 차단: ${outcome.denial.code}`);
      }
    });

    setRunning(false);
    setTick((t) => t + 1);
  };

  const tokenPct = Math.min(100, Math.round((snap.usedTokens / 4_000) * 100));

  return (
    <div className="ar-stack">
      <div className="ar-grid">
        {(
          [
            { id: 'acp', title: '① ACP (본인 계정)', desc: 'Antigravity · 외부 CLI (@agentclientprotocol/sdk)' },
            { id: 'byok', title: '② BYOK (본인 API)', desc: 'Gemini 4 Carbon · Neon · Helium · Hydrogen · Gemma 4 31B' },
            { id: 'managed', title: '③ 회사 Managed API', desc: '회사 게이트웨이 · 서버 할당량 · 플랜 거버넌스' },
          ] as const
        ).map((card) => (
          <Card key={card.id} variant={mode === card.id ? 'panel' : 'outlined'}>
            <Card.Header>
              <div className="ar-head">
                <Card.Title>{card.title}</Card.Title>
                {mode === card.id && <Badge variant="accent">선택됨</Badge>}
              </div>
              <Card.Description>{card.desc}</Card.Description>
            </Card.Header>
            <Card.Footer>
              <Button size="xs" variant={mode === card.id ? 'primary' : 'outline'} onClick={() => selectMode(card.id)}>
                이 백엔드 선택
              </Button>
            </Card.Footer>
          </Card>
        ))}
      </div>

      <Card variant="panel">
        <Card.Header>
          <div className="ar-head">
            <Card.Title className="ar-title-icon"><Zap size={15} /> Pipeline 거버넌스 + 모델 Hot-switch + 할당량</Card.Title>
            <Badge variant={snap.status === 'ok' ? 'success' : snap.status === 'warning' ? 'warning' : 'danger'}>
              Quota: {snap.status}
            </Badge>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="ar-stack">
            <div className="db-row">
              <select className="ar-select" value={selectedModel} onChange={(e) => selectModel(e.target.value)}>
                {modelsForMode.map((m) => (
                  <option key={m.id} value={m.id}>{m.label} ({m.providerId})</option>
                ))}
              </select>
              <Button size="sm" variant="primary" disabled={running} onClick={() => void runCall()}>
                {running ? '호출 중...' : 'Pipeline 실행'}
              </Button>
              <Button size="sm" variant={signedIn ? 'outline' : 'primary'} onClick={() => setSignedIn((v) => !v)}>
                {signedIn ? <><ShieldCheck size={13} /> 인증됨</> : <><ShieldAlert size={13} /> 미인증 시뮬레이션</>}
              </Button>
              <Button size="sm" variant={simulate429 ? 'primary' : 'outline'} onClick={() => setSimulate429((v) => !v)}>
                {simulate429 ? '429 폴백 ON' : '429 폴백 OFF'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { quota.reset(); setDenialMsg(null); setTick((t) => t + 1); }}>
                할당량 초기화
              </Button>
            </div>

            <ol className="ar-stages">
              {stageViews.map((s) => (
                <li key={s.name} data-kind={s.kind} data-state={s.state}>
                  <strong>{s.name}</strong>
                  <span className="ar-muted">{s.detail ?? s.state}</span>
                </li>
              ))}
            </ol>

            {denialMsg && (
              <div className="ar-lane" data-state="exceeded" role="alert">
                <strong>Pipeline 차단 (denied)</strong>
                <div>{denialMsg}</div>
              </div>
            )}
            {routeLog && <div className="ar-muted">라우팅: {routeLog}</div>}

            <Progress.Root value={tokenPct}>
              <div className="ar-head">
                <Progress.Label>사용 토큰 {snap.usedTokens} / 4,000 (남은 토큰 {snap.remainingTokens ?? '∞'})</Progress.Label>
                <Progress.Value />
              </div>
              <Progress.Track><Progress.Indicator /></Progress.Track>
            </Progress.Root>

            <dl className="ar-metrics">
              <div><dt>누적 비용</dt><dd>${snap.usedCostUsd}</dd></div>
              <div><dt>잔여 비용</dt><dd>{snap.remainingCostUsd !== null ? `$${snap.remainingCostUsd}` : '-'}</dd></div>
              <div><dt>RPM 잔량</dt><dd>{snap.rpmRemaining ?? '-'}</dd></div>
              <div><dt>실행 라운드</dt><dd>{snap.usedRounds}</dd></div>
            </dl>
          </div>
        </Card.Content>
      </Card>

      <Tabs.Root defaultValue="trace">
        <Tabs.List variant="line">
          <Tabs.Tab value="trace">Telemetry TraceView (Pipeline 단계 계측)</Tabs.Tab>
          <Tabs.Tab value="events">원시 이벤트 ({events.length})</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="trace">
          <StudioTelemetryPanel memory={studio.memory} lastTraceId={lastTraceId} />
        </Tabs.Panel>
        <Tabs.Panel value="events">
          <pre className="db-pre db-pre-tall">{events.map((e) => JSON.stringify(e)).join('\n') || 'Pipeline을 실행해 보세요.'}</pre>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '기능별 보기',
  order: 5,
  title: '4) 백엔드 (ACP · BYOK · Managed) & Pipeline',
  badge: 'pipeline + acp',
  exportPath: 'agent-runtime/providers/acp',
  description: 'packages/pipeline 거버넌스 단계(auth → entitlement → quota → route), @agentclientprotocol/sdk 실프로토콜 ACP, 429 자동 폴백, telemetry TraceView 계측을 함께 확인합니다.',
  spec: [
    { name: 'createPipeline + measureStages', type: 'pipeline + telemetry', description: '사전 인증/한도 검사(required/deny)와 실행 감싸기(wrap)를 스팬으로 계측한다' },
    { name: 'createAcpProvider', type: '(options) => AgentProvider', description: '@agentclientprotocol/sdk 기반 ACP 클라이언트 Provider' },
  ],
  render: (log) => <BackendQuotaDemo log={log} />,
} satisfies BookPage;
