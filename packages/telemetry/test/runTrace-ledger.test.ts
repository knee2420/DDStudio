import { describe, expect, it } from 'vitest';
import { createAgentLedger, createRunTrace } from '../src/agent';

describe('RunTrace & AgentLedger', () => {
  it('RunTrace 가 trace.jsonl 및 steps/NN_* 파일을 재현 가능하게 기록한다', () => {
    const trace = createRunTrace('run-001');
    trace.setStep(1);
    trace.event('loop_start', { model: 'gemini-4-neon' });
    const p = trace.writeStepFile(1, 'prompt.txt', 'hello prompt');
    trace.writeStepFile(1, 'response.json', { action: 'finish' });
    trace.writeJson('summary.json', { status: 'finished' });

    expect(p).toBe('steps/01_prompt.txt');
    const files = trace.files();
    expect(files['trace.jsonl']).toContain('"loop_start"');
    expect(files['steps/01_prompt.txt']).toBe('hello prompt');
    expect(files['steps/01_response.json']).toContain('"finish"');
    expect(files['summary.json']).toContain('"finished"');
  });

  it('AgentLedger 가 공급자 · 모델별 비용과 토큰을 집계한다', () => {
    const ledger = createAgentLedger();
    ledger.record({
      runId: 'r1',
      taskName: 'audit',
      provider: 'byok',
      model: 'gemini-4-neon',
      status: 'SUCCESS',
      durationSeconds: 1.2,
      cost: { inputTokens: 500, outputTokens: 200, cachedTokens: 100, costUsd: 0.002 },
    });
    ledger.record({
      runId: 'r2',
      taskName: 'audit',
      provider: 'acp',
      model: 'acp/gemini-4-carbon',
      status: 'FAILED',
      failureCode: 'QUOTA_EXHAUSTED',
      durationSeconds: 0.4,
      cost: { inputTokens: 100, outputTokens: 0, costUsd: 0 },
    });

    const totals = ledger.totals();
    expect(totals.runs).toBe(2);
    expect(totals.successes).toBe(1);
    expect(totals.failures).toBe(1);
    expect(totals.inputTokens).toBe(600);
    expect(totals.costUsd).toBe(0.002);
    expect(ledger.summarizeBy('provider')).toHaveLength(2);
  });
});
