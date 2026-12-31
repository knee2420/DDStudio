import { BUILTIN_HARNESS_PACKS } from 'harness-packs';
import { createDiskPackReader, loadHarnessPacksFromDisk } from 'harness-packs/node';
import { describe, expect, it } from 'vitest';
import {
  createApprovalService,
  createFallbackRouter,
  createPackLoader,
  createPolicyHarness,
  createProviderStateStore,
  createRetryPolicy,
  createRunLifecycleManager,
  createSessionRegistry,
  formatSkillAsPrompt,
  INTERRUPTED_CODE,
  parseResetAfterMs,
  parseSkillMarkdown,
  runProposalGates,
  runReActLoop,
  type StructuredLlmHarness,
} from '../src/index';
import { writeReActPrompt } from '../dev/prompts';

describe('harness-packs & packLoader', () => {
  it('순수 Markdown · Outline · Resource 팩만 로드하고 vdoc/vasset/reference/ag-ui 를 포함하지 않는다', () => {
    const loader = createPackLoader(BUILTIN_HARNESS_PACKS);
    expect(loader.packs()).toEqual(['authoring', 'blocknote-markdown', 'core', 'desktop', 'outline', 'resource', 'webPage', 'workspace']);

    const composed = loader.compose('composer', 'core');
    expect(composed).toContain('Markdown(.md)');
    expect(composed).toContain('Outline(.outline)');
    expect(composed.toLowerCase()).not.toContain('vdoc');
    expect(composed.toLowerCase()).not.toContain('vasset');
    expect(composed.toLowerCase()).not.toContain('ag-ui');

    const prevRev = loader.revision;
    loader.updateFile('core:rules/workspace-tail.md', '\n## 핫리로드 점검\n- 테스트 통과\n');
    expect(loader.revision).toBe(prevRev + 1);
    expect(loader.compose('composer', 'core')).toContain('핫리로드 점검');
  });

  it('경로 탈출 참조를 차단한다', () => {
    const loader = createPackLoader(BUILTIN_HARNESS_PACKS);
    expect(() => loader.text('core:../secret.txt')).toThrow();
  });

  it('Node 디스크 로더(harness-packs/node)가 실제 .json/.md 파일을 직접 읽고 mtime 캐시 및 경로 탈출 차단을 수행한다', () => {
    const reader = createDiskPackReader();
    expect(reader.packs()).toEqual(['authoring', 'blocknote-markdown', 'core', 'desktop', 'outline', 'resource', 'webPage', 'workspace']);
    expect(reader.readText('core:rules/workspace-head.md')).toContain('Markdown(.md)');
    expect(() => reader.readText('core:../package.json')).toThrow();

    const diskBundle = loadHarnessPacksFromDisk();
    const diskLoader = createPackLoader(diskBundle);
    expect(diskLoader.compose('composer', 'core')).toBe(createPackLoader(BUILTIN_HARNESS_PACKS).compose('composer', 'core'));
  });
});

describe('runProposalGates', () => {
  it('scope/잠금/restyle 수치 보존/출처 열람/근거 없는 수치/중복 후보 게이트를 정확히 검증한다', () => {
    const loader = createPackLoader(BUILTIN_HARNESS_PACKS);

    const restyleReport = runProposalGates(
      loader,
      {
        mode: 'restyle',
        targetLabel: 'sec-2',
        allowedTargets: new Set(['sec-2']),
        scopeTargets: new Set(['sec-2']),
        scopeLabel: 'sec-2',
        targets: {
          'sec-1': { content: '잠금 섹션', locked: true },
          'sec-2': { content: '할당량 기본 한도는 24,000tok이며 1회 자동 폴백한다.' },
        },
        corpus: '할당량 기본 한도는 24,000tok이며 1회 자동 폴백한다.',
        readPaths: new Set(['resources/specs/quota.md']),
      },
      [
        { title: '수치 누락', targets: { 'sec-2': '할당량 기본 한도 초과 시 자동 폴백한다.' }, sources: ['res:resources/specs/quota.md'] },
        { title: '미열람 + 과도 수치', targets: { 'sec-2': '할당량 기본 한도는 99,000tok이며 1회 자동 폴백한다.' }, sources: ['res:resources/specs/unread.md'] },
      ],
    );

    expect(restyleReport.ok).toBe(false);
    expect(restyleReport.errors.some((e) => e.includes('24000'))).toBe(true);
    expect(restyleReport.warnings.some((w) => w.includes('unread.md'))).toBe(true);
    expect(restyleReport.warnings.some((w) => w.includes('99000tok'))).toBe(true);
  });

  it('유사한 후보 둘을 diversity 게이트가 차단한다', () => {
    const loader = createPackLoader(BUILTIN_HARNESS_PACKS);
    const report = runProposalGates(
      loader,
      {
        mode: 'compose',
        targetLabel: 'sec-2',
        allowedTargets: new Set(['sec-2']),
        scopeTargets: new Set(['sec-2']),
        scopeLabel: 'sec-2',
        targets: { 'sec-2': { content: '' } },
        corpus: '할당량 기본 한도는 24,000tok이다.',
        readPaths: new Set(['resources/specs/quota.md']),
      },
      [
        { targets: { 'sec-2': '할당량 기본 한도는 24,000tok으로 설정한다.' }, sources: ['res:resources/specs/quota.md'] },
        { targets: { 'sec-2': '할당량 기본 한도는 24,000tok으로 설정한다!' }, sources: ['res:resources/specs/quota.md'] },
      ],
    );
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('유사도'))).toBe(true);
  });
});

describe('FallbackRouter · ProviderState · RunLifecycle · ReActLoop · SessionRegistry', () => {
  it('Resets in 문자열 파싱 + 쿼터 소진 시 차단 기억 및 보조 공급자 자동 폴백', async () => {
    expect(parseResetAfterMs('Quota exceeded. Resets in 2h15m30s')).toBe((2 * 3600 + 15 * 60 + 30) * 1000);

    const state = createProviderStateStore();
    let primaryCalls = 0;
    const primary: StructuredLlmHarness = {
      name: 'acp-cli',
      provider: 'acp',
      model: 'acp/gemini-4-neon',
      timeoutSeconds: 60,
      async runStructured() {
        primaryCalls += 1;
        return {
          ok: false,
          status: 'ERROR',
          provider: 'acp',
          model: 'acp/gemini-4-neon',
          error: 'Quota exhausted. Resets in 1h10m',
          durationSeconds: 0.05,
          telemetry: {},
        };
      },
    };
    const fallback: StructuredLlmHarness = {
      name: 'byok',
      provider: 'byok',
      model: 'gemini-4-hydrogen',
      timeoutSeconds: 60,
      async runStructured() {
        return {
          ok: true,
          status: 'OK',
          provider: 'byok',
          model: 'gemini-4-hydrogen',
          structuredOutput: { thought: 'ok', action: 'finish', args: { done: true } },
          totalTokens: 120,
          durationSeconds: 0.04,
          telemetry: {},
        };
      },
    };

    const routed = createFallbackRouter({ primary, fallback, providerState: state });
    const policy = createPolicyHarness(() => routed);

    const first = await policy.runStructured({ prompt: 'test 1' });
    expect(first.ok).toBe(true);
    expect(first.provider).toBe('byok');
    expect(first.telemetry['fallback_used']).toBe(true);
    expect(state.isBlocked('acp')).toBe(true);
    expect(primaryCalls).toBe(1);

    // 두 번째 호출은 차단 기억으로 인해 primary 를 부르지 않고 바로 폴백한다
    const second = await policy.runStructured({ prompt: 'test 2' });
    expect(second.ok).toBe(true);
    expect(second.telemetry['skipped_primary']).toBe(true);
    expect(primaryCalls).toBe(1);
  });

  it('ReActLoop · SKILL.md 직렬화 · RunLifecycleManager(대기/승인/재개/고아정리/원장) 연동', async () => {
    const loader = createPackLoader(BUILTIN_HARNESS_PACKS);
    const skill = parseSkillMarkdown('md', loader.text('blocknote-markdown:skills/markdown_editor/SKILL.md'));
    expect(formatSkillAsPrompt(skill)).toContain('# SKILL: blocknote-markdown');

    const approvals = createApprovalService();
    const ledgerRecords: unknown[] = [];
    const lifecycle = createRunLifecycleManager({
      approvals,
      policy: createRetryPolicy(3),
      ledger: { record: (entry) => ledgerRecords.push(entry) },
    });

    lifecycle.registerUseCase('audit', async () => ({ ok: true }));

    let stepIdx = 0;
    const harness: StructuredLlmHarness = {
      name: 'sim',
      provider: 'byok',
      model: 'gemini-4-neon',
      timeoutSeconds: 30,
      async runStructured() {
        stepIdx += 1;
        return {
          ok: true,
          status: 'OK',
          provider: 'byok',
          model: 'gemini-4-neon',
          structuredOutput:
            stepIdx === 1
              ? { thought: '목차 확인', action: 'list', args: {} }
              : { thought: '완료', action: 'finish', args: { result: 'ok' } },
          totalTokens: 200,
          durationSeconds: 0.02,
          telemetry: {},
        };
      },
    };

    const { run, result } = await lifecycle.execute('audit', async (_report, runId) => {
      const res = await runReActLoop({
        task: '문서 점검',
        writePrompt: writeReActPrompt,
        harness,
        tools: [
          { name: 'list', description: '목차 조회', run: () => ({ ok: true, observation: { count: 2 } }) },
          { name: 'finish', description: '종료', terminal: true, run: (a) => ({ ok: true, terminal: true, observation: a }) },
        ],
      });
      lifecycle.recordCost(runId, { inputTokens: 280, outputTokens: 120, costUsd: 0.001 }, { provider: 'byok', model: 'gemini-4-neon' });
      return res;
    });

    expect(run.status).toBe('succeeded');
    expect(result.status).toBe('finished');
    expect(result.steps).toHaveLength(2);
    expect(ledgerRecords).toHaveLength(1);

    // 실패 코드 → Agreement 발급 → 승인 및 재개
    const failedRun = lifecycle.submit(
      'audit',
      async (_r, runId) => {
        lifecycle.settleFailure(runId, { errorCode: 'QUOTA_EXHAUSTED', reason: 'API 키 필요' });
        return {};
      },
      { runInput: { useCase: 'audit', payload: {} } },
    );
    await new Promise((r) => setTimeout(r, 20));
    const waiting = lifecycle.get(failedRun.runId);
    expect(waiting?.status).toBe('waiting_for_configuration');
    expect(approvals.listPending()).toHaveLength(1);
    expect(lifecycle.sweepOrphans()).toHaveLength(0); // 대기 중 실행은 고아로 정리하지 않는다

    const agrId = waiting!.agreementId!;
    approvals.decide(agrId, true);
    await lifecycle.resume(failedRun.runId);
    await new Promise((r) => setTimeout(r, 20));
    expect(lifecycle.get(failedRun.runId)?.status).toBe('succeeded');
    expect(INTERRUPTED_CODE).toBe('AGENT_RUN_INTERRUPTED');
  });

  it('SessionRegistry 멀티 세션 · 직전 탭 복귀 · 경로 리매핑 · 완료/재열기', () => {
    const reg = createSessionRegistry({ mainKey: 'main' });
    const s1 = reg.createAnchored({ surface: 'markdown', path: 'docs/a.md', itemIds: ['sec-1'], label: 'a.md · 섹션' }, { instruction: '요약' });
    reg.setForeground(s1.key);
    expect(reg.tabState().foreground).toBe(s1.key);
    expect(reg.tabState().canGoBack).toBe(true);

    reg.back();
    expect(reg.tabState().foreground).toBe('main');

    reg.remapPath('docs/a.md', 'docs/renamed.md');
    expect(reg.get(s1.key)?.anchor?.path).toBe('docs/renamed.md');

    reg.complete(s1.key);
    expect(reg.get(s1.key)?.lifecycle).toBe('completed');
    reg.reopen(s1.key);
    expect(reg.get(s1.key)?.lifecycle).toBe('active');
    expect(reg.tabState().foreground).toBe(s1.key);
  });
});
