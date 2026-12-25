import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { GitBranch, Play, Square, XCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createAgentRuntime,
  createModelRouter,
  createOrchestrator,
  createQuotaTracker,
  createWorkerPoolExecutor,
  type MissionHandle,
  type MissionProgress,
  type SubagentMissionTask,
} from '../../src/index';
import { createDynamicScriptedProvider } from '../../src/providers/scripted/index';
import { createSampleContextManager, createSampleProfileRegistry, createSampleTools, SAMPLE_CONTEXT_ITEMS } from '../fixtures';
import { createStudioTelemetry, StudioTelemetryPanel } from '../studio';

const SUBTASKS: readonly SubagentMissionTask[] = [
  { id: 'sub-research', name: '자료·PDF 조사', profileId: 'researcher', prompt: 'PDF 벤치마크와 기존 문서를 조사해 핵심 제약 3가지를 뽑아줘', limits: { rounds: 4, costUsd: 0.2 } },
  { id: 'sub-arch', name: '아키텍처 경계 감사', profileId: 'architect', prompt: '패키지 경계와 계약 충돌 여부를 점검해줘', limits: { rounds: 4, costUsd: 0.25 } },
  { id: 'sub-perf', name: '토큰·캐시 효율 분석', profileId: 'researcher', prompt: '프롬프트 캐시 안정 접두사 비율과 압축 전략을 검토해줘', limits: { rounds: 3, costUsd: 0.15 } },
  { id: 'sub-verify', name: '근거 교차 검증', profileId: 'verifier', prompt: '선행 서브에이전트 결과의 근거와 누락을 교차 검증해줘', dependsOn: ['sub-research', 'sub-arch', 'sub-perf'], limits: { rounds: 3, costUsd: 0.15 } },
];

function OrchestrationParallelDemo({ log }: { log: (message: string) => void }) {
  const studio = useMemo(() => createStudioTelemetry('agent-runtime.orchestrator'), []);
  const [mode, setMode] = useState<'parallel' | 'sequential' | 'dag'>('dag');
  const [maxConcurrency, setMaxConcurrency] = useState(3);
  const [poolSize, setPoolSize] = useState(3);
  const [progress, setProgress] = useState<MissionProgress | null>(null);
  const [lastTraceId, setLastTraceId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const handleRef = useRef<MissionHandle | null>(null);

  const profiles = useMemo(() => createSampleProfileRegistry(), []);
  const contextManager = useMemo(() => createSampleContextManager(), []);
  const allTools = useMemo(() => createSampleTools(), []);
  const executor = useMemo(() => createWorkerPoolExecutor(poolSize), [poolSize]);

  useEffect(() => () => void studio.telemetry.dispose(), [studio]);

  const startMission = async () => {
    setRunning(true);
    const router = createModelRouter({ initialSelection: { mode: 'byok', providerId: 'scripted', modelId: 'gemini-4-neon' } });
    for (const m of router.listModels()) router.registerModel({ ...m, providerId: 'scripted' });
    const quota = createQuotaTracker({ limits: { maxTokens: 50_000, costUsd: 1.0, rounds: 20 }, lookupModel: (id) => router.getModel(id) });

    await studio.agent.agent({ name: `mission.${mode}`, id: 'orchestrator' }, async (rootSpan) => {
      setLastTraceId(rootSpan.traceId);
      const subSpans = new Map<string, () => void>();

      const provider = createDynamicScriptedProvider(({ profileId, sessionId }) => {
        const delay = sessionId.includes('sub-arch') ? 190 : sessionId.includes('sub-research') ? 140 : 100;
        if (sessionId.includes('__synthesis__')) {
          return [
            { thought: ['모든 서브에이전트 산출물을 종합하고 우선순위를 정렬 중...'], delayMs: 80 },
            { text: ['[최종 종합 보고서] ', '4개 레인 결과를 통합해 실행 계획을 확정했습니다.'], delayMs: 90 },
            { usage: { input: 1_200, output: 460, cached: 600 } },
          ];
        }
        return [
          { thought: [`[${profileId}] 할당된 범위 병렬 분석 시작`], delayMs: delay },
          { call: { name: 'read_doc', input: { uri: `spec/${profileId}.md` } } },
          { text: [`[${profileId}] 분석 완료 — 핵심 근거 확보.`], delayMs: delay },
          { usage: { input: 620, output: 240, cached: 250 } },
        ];
      }, 'scripted');

      const runtime = createAgentRuntime({
        providers: [provider],
        tools: allTools,
        quota,
        observer: {
          onRunStart: ({ sessionId, profileId, model }) => {
            const label = sessionId.split(':').at(-1) ?? sessionId;
            const span = studio.telemetry.start(`subagent ${label}`, { parent: rootSpan, attributes: { profile: profileId, model } });
            subSpans.set(sessionId, () => span.end());
          },
          onRunEnd: ({ sessionId }) => {
            subSpans.get(sessionId)?.();
            subSpans.delete(sessionId);
          },
          onToolCall: ({ name, callId, durationMs }) => {
            studio.agent.tool({ name, callId, parent: rootSpan, attributes: { duration_ms: durationMs } }, () => undefined);
          },
          onUsage: ({ model, usage }) => {
            studio.agent.model({ provider: 'scripted', model: model ?? 'gemini-4-neon', parent: rootSpan }, (m) => {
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
        allTools,
        executor,
      });

      const handle = orchestrator.runMission(
        {
          missionId: `mission-${Date.now()}`,
          mode,
          orchestratorProfileId: 'orchestrator',
          goal: 'agent-runtime 신규 아키텍처 정합성 및 성능 종합 점검',
          subtasks: SUBTASKS,
          sharedContext: SAMPLE_CONTEXT_ITEMS.slice(0, 4),
          maxConcurrency,
          limits: { minutes: 10, rounds: 15, costUsd: 1.0 },
        },
        (snap) => setProgress(snap),
      );
      handleRef.current = handle;
      log(`미션 시작 (${mode.toUpperCase()} · 동시성 ${maxConcurrency} · 워커풀 ${poolSize})`);
      const final = await handle.done;
      setProgress(final);
      handleRef.current = null;
      log(`미션 종료: ${final.state}`);
    });
    setRunning(false);
  };

  const slots = executor.slots();

  return (
    <div className="ar-stack">
      <Card variant="panel">
        <Card.Header>
          <div className="ar-head">
            <Card.Title className="ar-title-icon"><GitBranch size={15} /> 오케스트레이션 모드 · 워커 풀 · 취소 전파</Card.Title>
            <Badge variant={progress?.state === 'done' ? 'success' : running ? 'accent' : progress?.state === 'cancelled' ? 'danger' : 'neutral'}>
              {progress?.state ?? '대기'}
            </Badge>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="ar-stack">
            <div className="db-row">
              {(['dag', 'parallel', 'sequential'] as const).map((m) => (
                <Button key={m} size="sm" variant={mode === m ? 'primary' : 'outline'} disabled={running} onClick={() => setMode(m)}>
                  {m === 'dag' ? 'DAG (3 병렬 → 1 검증 → 종합)' : m === 'parallel' ? 'Parallel (전원 동시)' : 'Sequential (순차)'}
                </Button>
              ))}
              <label className="ar-muted">
                최대 동시성 ({maxConcurrency})
                <input type="range" min={1} max={5} value={maxConcurrency} disabled={running} onChange={(e) => setMaxConcurrency(Number(e.target.value))} />
              </label>
              <label className="ar-muted">
                워커 풀 ({poolSize})
                <input type="range" min={1} max={5} value={poolSize} disabled={running} onChange={(e) => setPoolSize(Number(e.target.value))} />
              </label>
            </div>
            <div className="db-row">
              <Button size="sm" variant="primary" disabled={running} onClick={() => void startMission()}>
                <Play size={13} /> {running ? '실행 중...' : '멀티 에이전트 미션 실행'}
              </Button>
              <Button size="sm" variant="outline" disabled={!running} onClick={() => { handleRef.current?.stop(); log('안전 정지(Stop) 요청'); }}>
                <Square size={13} /> 안전 정지
              </Button>
              <Button size="sm" variant="outline" disabled={!running} onClick={() => { handleRef.current?.cancel(); log('전체 취소 (부모 → 자식 전파)'); }}>
                <XCircle size={13} /> 전체 취소
              </Button>
            </div>
          </div>
        </Card.Content>
      </Card>

      <Tabs.Root defaultValue="lanes">
        <Tabs.List variant="line">
          <Tabs.Tab value="lanes">병렬 레인 & 워커 풀</Tabs.Tab>
          <Tabs.Tab value="waterfall">병렬 실행 Gantt Waterfall (telemetry TraceView)</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="lanes">
          <div className="ar-stack">
            <div className="ar-grid">
              {slots.map((slot) => (
                <div key={slot.workerId} className="ar-lane" data-state={slot.busy ? 'running' : undefined}>
                  <div className="ar-head">
                    <strong>{slot.workerId}</strong>
                    <Badge variant={slot.busy ? 'accent' : 'neutral'}>{slot.busy ? '작업 중' : '유휴'}</Badge>
                  </div>
                  <div className="ar-muted">할당 태스크: {slot.currentTaskId ?? '-'} · 완료 {slot.completedCount}건</div>
                </div>
              ))}
            </div>

            <div className="ar-grid">
              {(progress?.scheduled ?? []).map((task) => {
                const result = progress?.results.find((r) => r.id === task.id) ?? (task.id === '__synthesis__' ? progress?.synthesis : undefined);
                return (
                  <div key={task.id} className="ar-lane" data-state={task.state}>
                    <div className="ar-head">
                      <strong>{task.name}</strong>
                      <Badge variant={task.state === 'done' ? 'success' : task.state === 'running' ? 'accent' : task.state === 'cancelled' || task.state === 'failed' ? 'danger' : 'neutral'}>
                        {task.state}
                      </Badge>
                    </div>
                    <div className="ar-muted">
                      {task.profileId} · {task.workerId ?? '대기'}{result ? ` · ${result.modelId} · ${result.durationMs}ms` : ''}
                    </div>
                    {task.state === 'running' && task.id !== '__synthesis__' && (
                      <Button size="xs" variant="outline" onClick={() => { handleRef.current?.cancelSubagent(task.id); log(`개별 취소: ${task.name}`); }}>
                        이 서브에이전트만 취소
                      </Button>
                    )}
                    {result?.output && <pre className="db-pre">{result.output}</pre>}
                  </div>
                );
              })}
            </div>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="waterfall">
          <StudioTelemetryPanel memory={studio.memory} lastTraceId={lastTraceId} />
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

export default {
  group: '기능별 보기',
  order: 4,
  title: '3) 멀티 오케스트레이션 · 병렬 실행',
  badge: 'telemetry waterfall',
  exportPath: 'agent-runtime',
  description: 'Parallel · Sequential · DAG 병렬 실행과 워커 풀, 개별/전체 취소 전파를 telemetry/react의 실시간 Gantt Waterfall(TraceView)로 시각화합니다.',
  spec: [
    { name: 'createOrchestrator', type: '(options) => Orchestrator', description: '프로파일·컨텍스트·라우터·스케줄러·취소 트리를 통합 조율한다' },
    { name: 'TraceView', type: 'telemetry/react', description: '병렬 서브에이전트 스팬이 동시에 겹쳐 실행되는 타임라인을 막대로 확인한다' },
  ],
  render: (log) => <OrchestrationParallelDemo log={log} />,
} satisfies BookPage;
