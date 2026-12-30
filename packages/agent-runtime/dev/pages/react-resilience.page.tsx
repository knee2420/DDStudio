import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Card } from 'design-kit/core/layout/card';
import { Tabs } from 'design-kit/core/layout/tabs';
import { BUILTIN_HARNESS_PACKS } from 'harness-packs';
import { Play, RefreshCw, RotateCcw, ShieldAlert, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createAgentLedger, createRunTrace, type RunTrace } from 'telemetry/agent';
import {
  createApprovalService,
  createFallbackRouter,
  createPackLoader,
  createProviderStateStore,
  createRunLifecycleManager,
  formatRemainingTime,
  formatSkillAsPrompt,
  parseSkillMarkdown,
  runReActLoop,
  type ReActLoopResult,
  type StructuredLlmHarness,
} from '../../src/index';
import { writeReActPrompt } from '../prompts';

function ReactResiliencePage({ log }: { log: (message: string) => void }) {
  const loader = useMemo(() => createPackLoader(BUILTIN_HARNESS_PACKS), []);
  const providerState = useMemo(() => createProviderStateStore(), []);
  const approvals = useMemo(() => createApprovalService(), []);
  const ledger = useMemo(() => createAgentLedger(), []);
  const lifecycle = useMemo(() => createRunLifecycleManager({ approvals, ledger }), [approvals, ledger]);

  const [rev, setRev] = useState(0);
  const [simulateQuotaExhausted, setSimulateQuotaExhausted] = useState(true);
  const [fallbackConfigured, setFallbackConfigured] = useState(true);
  const [reactResult, setReactResult] = useState<ReActLoopResult | null>(null);
  const [traceSnapshot, setTraceSnapshot] = useState<RunTrace | null>(null);
  const [selectedTraceFile, setSelectedTraceFile] = useState('trace.jsonl');
  const [routeLog, setRouteLog] = useState<string[]>([]);
  void rev;

  const runReactDemo = async () => {
    const trace = createRunTrace(`react-${Date.now().toString(36)}`);
    const skill = parseSkillMarkdown('blocknote-markdown', loader.text('blocknote-markdown:skills/markdown_editor/SKILL.md'));
    const skillPrompt = formatSkillAsPrompt(skill, { maxChars: 6000 });
    const logs: string[] = [];

    let turn = 0;
    const primary: StructuredLlmHarness = {
      name: 'acp-cli',
      provider: 'acp',
      model: 'acp/gemini-4-neon',
      timeoutSeconds: 60,
      async runStructured() {
        await new Promise((r) => setTimeout(r, 80));
        if (simulateQuotaExhausted) {
          return {
            ok: false,
            status: 'ERROR',
            provider: 'acp',
            model: 'acp/gemini-4-neon',
            error: 'Quota exhausted for acp/gemini-4-neon. Resets in 2h15m',
            durationSeconds: 0.08,
            telemetry: {},
          };
        }
        turn += 1;
        return makeDecision(turn, 'acp', 'acp/gemini-4-neon');
      },
    };

    const fallback: StructuredLlmHarness = {
      name: 'google-api',
      provider: 'byok',
      model: 'gemini-4-hydrogen',
      timeoutSeconds: 60,
      async runStructured() {
        await new Promise((r) => setTimeout(r, 90));
        turn += 1;
        return makeDecision(turn, 'byok', 'gemini-4-hydrogen');
      },
    };

    const routed = createFallbackRouter({
      primary,
      fallback,
      isFallbackConfigured: () => fallbackConfigured,
      providerState,
      onRouteProgress: (info) => {
        logs.push(`[${info.phase}] provider=${info.provider ?? '-'} model=${info.model ?? '-'} (${info.routeReason})`);
      },
    });

    lifecycle.registerUseCase('markdown-audit', async () => ({ resumed: true, checkedAt: new Date().toISOString() }));

    const { run } = await lifecycle.execute(
      'markdown-audit',
      async (reportProgress, runId) => {
        const res = await runReActLoop({
          task: 'docs/runtime-spec.md 의 목차를 확인하고 누락된 폴백 설명을 보강 완료하라.',
          writePrompt: writeReActPrompt,
          harness: routed,
          skillPrompt,
          trace,
          config: { maxSteps: 5, fullHistorySteps: 3 },
          tools: [
            {
              name: 'markdown.list_headings',
              description: 'Markdown 헤딩 목록 조회',
              run: () => ({ ok: true, observation: { headings: ['## 1. 세션 및 권한 모드', '## 2. 폴백 라우팅 및 쿼터'] } }),
            },
            {
              name: 'markdown.propose_patch',
              description: 'Markdown 섹션 패치 제출',
              run: (args) => ({ ok: true, observation: { staged: true, target: args.targetId ?? 'sec-2' } }),
            },
            {
              name: 'finish',
              description: '최종 결과 제출 후 종료',
              terminal: true,
              run: (args) => ({ ok: true, terminal: true, observation: { summary: args.summary ?? '완료' } }),
            },
          ],
          onStep: (step) => reportProgress({ step: step.step, action: step.action }),
        });

        setReactResult(res);
        setTraceSnapshot(trace);
        setSelectedTraceFile('trace.jsonl');
        setRouteLog(logs);

        if (res.status === 'llm_failed') {
          lifecycle.settleFailure(runId, {
            errorCode: fallbackConfigured ? 'PRIMARY_AND_FALLBACK_UNAVAILABLE' : 'FALLBACK_NOT_CONFIGURED',
            docId: 'docs/runtime-spec.md',
            reason: '보조 API 키 설정이 필요합니다.',
          });
        } else {
          lifecycle.recordCost(
            runId,
            { inputTokens: Math.round(res.totalTokens * 0.7), outputTokens: Math.round(res.totalTokens * 0.3), costUsd: 0.0012 },
            { provider: simulateQuotaExhausted ? 'byok' : 'acp', model: simulateQuotaExhausted ? 'gemini-4-hydrogen' : 'acp/gemini-4-neon', durationSeconds: res.durationSeconds },
          );
        }
        return res;
      },
      {
        docId: 'docs/runtime-spec.md',
        runInput: { useCase: 'markdown-audit', payload: { path: 'docs/runtime-spec.md' }, docId: 'docs/runtime-spec.md' },
      },
    );

    setRev((r) => r + 1);
    log(`ReAct + Lifecycle 실행 완료: run=${run.runId}, status=${run.status}`);
  };

  const blockedList = providerState.listBlocked();
  const runs = lifecycle.listAll();
  const pendingAgreements = approvals.listPending();
  const traceFiles = traceSnapshot?.files() ?? {};
  const traceFileKeys = Object.keys(traceFiles).sort();
  const totals = ledger.totals();

  return (
    <div className="ar-stack">
      <Card variant="panel">
        <Card.Header>
          <div className="ar-head">
            <Card.Title className="ar-title-icon"><Zap size={15} /> ReAct 루프 · 대칭 폴백 · RunLifecycle · RunTrace</Card.Title>
            <div className="db-row">
              <label className="ar-muted">
                <input type="checkbox" checked={simulateQuotaExhausted} onChange={(e) => setSimulateQuotaExhausted(e.target.checked)} /> 주 공급자(ACP) 쿼터 소진 시뮬레이션
              </label>
              <label className="ar-muted">
                <input type="checkbox" checked={fallbackConfigured} onChange={(e) => setFallbackConfigured(e.target.checked)} /> 보조 공급자(BYOK) 설정됨
              </label>
            </div>
          </div>
        </Card.Header>
        <Card.Content>
          <div className="db-row">
            <Button size="sm" variant="primary" onClick={() => void runReactDemo()}>
              <Play size={13} /> ReAct + 폴백 실행
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                providerState.clear('acp');
                providerState.clear('byok');
                setRev((r) => r + 1);
                log('공급자 차단 상태 초기화');
              }}
            >
              <RefreshCw size={13} /> 차단 상태 초기화
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const swept = lifecycle.sweepOrphans();
                setRev((r) => r + 1);
                log(`고아 실행 정리(sweepOrphans): ${swept.length}건`);
              }}
            >
              <RotateCcw size={13} /> 부팅 고아 정리
            </Button>
          </div>
        </Card.Content>
      </Card>

      {pendingAgreements.length > 0 && (
        <Card variant="outlined">
          <Card.Header>
            <Card.Title className="ar-title-icon"><ShieldAlert size={15} /> 대기 중인 Agreement 토큰 ({pendingAgreements.length})</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="ar-stack">
              {pendingAgreements.map((agr) => (
                <div key={agr.agreementId} className="ar-lane" data-state="waiting_approval">
                  <div className="ar-head">
                    <strong>{agr.kind} · {agr.agreementId}</strong>
                    <Badge variant="warning">pending</Badge>
                  </div>
                  <div className="ar-muted">{agr.reason}</div>
                  <div className="db-row">
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={async () => {
                        approvals.decide(agr.agreementId, true);
                        setFallbackConfigured(true);
                        if (agr.runId) await lifecycle.resume(agr.runId);
                        setRev((r) => r + 1);
                        log(`Agreement 승인 및 Run 재개: ${agr.runId}`);
                      }}
                    >
                      보조 API 설정 완료 · 실행 재개
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        approvals.decide(agr.agreementId, false);
                        setRev((r) => r + 1);
                      }}
                    >
                      거절
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      )}

      <Tabs.Root defaultValue="react">
        <Tabs.List variant="line">
          <Tabs.Tab value="react">ReAct 단계 & 라우팅 ({reactResult?.steps.length ?? 0})</Tabs.Tab>
          <Tabs.Tab value="trace">RunTrace 파일 ({traceFileKeys.length})</Tabs.Tab>
          <Tabs.Tab value="state">ProviderState ({blockedList.length}) · RunLifecycle ({runs.length})</Tabs.Tab>
          <Tabs.Tab value="ledger">정본 원장 Ledger (${totals.costUsd})</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="react">
          <div className="ar-split">
            <Card variant="outlined">
              <Card.Header>
                <div className="ar-head">
                  <Card.Title>ReAct Steps</Card.Title>
                  <Badge variant={reactResult?.status === 'finished' ? 'success' : reactResult ? 'danger' : 'neutral'}>
                    {reactResult?.status ?? '대기'}
                  </Badge>
                </div>
              </Card.Header>
              <Card.Content>
                <div className="ar-stack">
                  {(reactResult?.steps ?? []).map((s) => (
                    <div key={s.step} className="ar-lane" data-state={s.ok ? 'done' : 'failed'}>
                      <div className="ar-head">
                        <strong>Step {s.step} · <code>{s.action}</code></strong>
                        <span className="ar-muted">{s.durationMs}ms</span>
                      </div>
                      <div className="ar-muted">thought: {s.thought}</div>
                      <pre className="db-pre">{JSON.stringify(s.observation, null, 2)}</pre>
                    </div>
                  ))}
                  {!reactResult && <p className="ar-muted">상단 버튼을 눌러 ReAct + 폴백을 실행하세요.</p>}
                </div>
              </Card.Content>
            </Card>

            <Card variant="outlined">
              <Card.Header><Card.Title>Fallback 라우팅 로그</Card.Title></Card.Header>
              <Card.Content>
                <pre className="db-pre">{routeLog.length ? routeLog.join('\n') : '(아직 실행 이력이 없습니다)'}</pre>
              </Card.Content>
            </Card>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="trace">
          <div className="ar-split">
            <Card variant="outlined">
              <Card.Header><Card.Title>재현 파일 목록</Card.Title></Card.Header>
              <Card.Content>
                <div className="ar-stack">
                  {traceFileKeys.map((k) => (
                    <Button key={k} size="xs" variant={selectedTraceFile === k ? 'primary' : 'ghost'} onClick={() => setSelectedTraceFile(k)}>
                      {k}
                    </Button>
                  ))}
                </div>
              </Card.Content>
            </Card>
            <Card variant="outlined">
              <Card.Header><Card.Title>{selectedTraceFile}</Card.Title></Card.Header>
              <Card.Content>
                <pre className="db-pre" style={{ maxHeight: 340, overflow: 'auto' }}>
                  {traceFiles[selectedTraceFile] ?? '(실행 후 trace.jsonl 및 steps/NN_* 파일이 생성됩니다)'}
                </pre>
              </Card.Content>
            </Card>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="state">
          <div className="ar-split">
            <Card variant="outlined">
              <Card.Header><Card.Title>차단된 공급자 (`ProviderStateStore`)</Card.Title></Card.Header>
              <Card.Content>
                {blockedList.length === 0 ? (
                  <p className="ar-muted">차단된 공급자가 없습니다.</p>
                ) : (
                  <div className="ar-stack">
                    {blockedList.map((b) => (
                      <div key={b.providerId} className="ar-lane" data-state="warning">
                        <strong>{b.providerId} · {b.reason}</strong>
                        <span className="ar-muted">복구 예정: {formatRemainingTime(b.blockedUntil)} ({b.blockedUntil})</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card.Content>
            </Card>

            <Card variant="outlined">
              <Card.Header><Card.Title>실행 이력 (`RunLifecycleManager`)</Card.Title></Card.Header>
              <Card.Content>
                <table className="ar-table">
                  <thead>
                    <tr><th>Run ID</th><th>상태</th><th>오류/토큰</th><th>이벤트</th></tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.runId}>
                        <td><code>{r.runId}</code></td>
                        <td><Badge variant={r.status === 'succeeded' ? 'success' : r.status === 'failed' ? 'danger' : 'warning'}>{r.status}</Badge></td>
                        <td>{r.errorCode ?? r.agreementId ?? '-'}</td>
                        <td>{r.events.length}건</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card.Content>
            </Card>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="ledger">
          <Card variant="outlined">
            <Card.Header><Card.Title>정본 비용 원장 (`AgentLedger`)</Card.Title></Card.Header>
            <Card.Content>
              <dl className="ar-metrics" style={{ marginBottom: 12 }}>
                <div><dt>총 실행</dt><dd>{totals.runs}건</dd></div>
                <div><dt>입력 토큰</dt><dd>{totals.inputTokens}</dd></div>
                <div><dt>출력 토큰</dt><dd>{totals.outputTokens}</dd></div>
                <div><dt>누적 비용</dt><dd>${totals.costUsd}</dd></div>
              </dl>
              <table className="ar-table">
                <thead>
                  <tr><th>Run</th><th>공급자</th><th>모델</th><th>상태</th><th>비용</th></tr>
                </thead>
                <tbody>
                  {ledger.entries().map((e) => (
                    <tr key={e.id}>
                      <td><code>{e.runId}</code></td>
                      <td>{e.provider}</td>
                      <td><code>{e.model}</code></td>
                      <td>{e.status}</td>
                      <td>${e.cost.costUsd}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card.Content>
          </Card>
        </Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

function makeDecision(turn: number, provider: string, model: string) {
  if (turn === 1) {
    return {
      ok: true,
      status: 'OK' as const,
      provider,
      model,
      structuredOutput: {
        thought: '먼저 Markdown 문서의 헤딩 목차를 조회해 수정할 섹션 ID를 확인한다.',
        action: 'markdown.list_headings',
        args: { path: 'docs/runtime-spec.md' },
      },
      inputTokens: 320,
      outputTokens: 90,
      totalTokens: 410,
      durationSeconds: 0.09,
      telemetry: {},
    };
  }
  if (turn === 2) {
    return {
      ok: true,
      status: 'OK' as const,
      provider,
      model,
      structuredOutput: {
        thought: 'sec-2가 확인되었으므로 폴백 설명 보강 패치를 Staged 큐에 제출한다.',
        action: 'markdown.propose_patch',
        args: { path: 'docs/runtime-spec.md', targetId: 'sec-2' },
      },
      inputTokens: 410,
      outputTokens: 110,
      totalTokens: 520,
      durationSeconds: 0.1,
      telemetry: {},
    };
  }
  return {
    ok: true,
    status: 'OK' as const,
    provider,
    model,
    structuredOutput: {
      thought: '패치가 정상 스테이징되었으므로 요약과 함께 종료한다.',
      action: 'finish',
      args: { summary: 'docs/runtime-spec.md#sec-2 보강 패치 제출 완료' },
    },
    inputTokens: 460,
    outputTokens: 85,
    totalTokens: 545,
    durationSeconds: 0.08,
    telemetry: {},
  };
}

export default {
  group: '코어 모듈',
  order: 6,
  title: 'ReAct · 폴백 · 복구 · Trace',
  badge: 'agent-core',
  exportPath: 'agent-runtime',
  description: '무상태 ReAct 루프, 대칭 폴백 라우팅(QUOTA_EXHAUSTED + Resets in 파싱), RunLifecycleManager(Agreement 대기/재개/고아 정리), RunTrace 재현 파일 및 AgentLedger 정본 원장을 통합 검증합니다.',
  spec: [
    { name: 'runReActLoop + createRunTrace', type: 'agent-runtime + telemetry/agent', description: 'thought/action/args 구조화 턴 실행과 trace.jsonl + steps/NN_* 재현 기록' },
    { name: 'createFallbackRouter + createRunLifecycleManager', type: 'agent-runtime', description: '차단 기억 · 자동 폴백 · Agreement 대기 토큰 · 원장 단일 기록' },
  ],
  render: (log) => <ReactResiliencePage log={log} />,
} satisfies BookPage;
