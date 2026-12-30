import type { TaskId } from 'contracts';
import type { Measurement } from 'telemetry';
import { Disposable } from '../../../base/common/lifecycle';
import { IAgentBackendHostService } from '../../agentBackends/common/agentBackends';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { hostContributions } from '../../instantiation/common/contributions';
import { AppError } from '../../ipc/common/appError';
import { agentFlow, ITelemetryService } from '../../telemetry/common/telemetry';

/** 맡긴 일 하나와 에이전트에게 가기까지의 준비, 그리고 그 안의 모델 부르기를 잰다. agent 본체는 재는 도구를 모르고 쓴 양만 알린다 */
class AgentMeter extends Disposable {
  constructor(telemetry: ITelemetryService, backends: IAgentBackendHostService, tasks: ITaskHostService) {
    super();
    if (!telemetry.enabled) return;
    const preparing = new Map<TaskId, Measurement>();
    this.register(
      tasks.onDidBegin(({ taskId }) => {
        const run = telemetry.flows.begin(agentFlow(taskId), 'agent.run', { parent: null, untilEnd: true, attributes: { session: tasks.requireRunning(taskId).run.request.conversationId } });
        preparing.set(taskId, run.start('agent.prepare'));
      }),
    );
    this.register(
      backends.onDidLaunch(({ taskId, launch: { backendId, model } }) => {
        telemetry.flows.get(agentFlow(taskId))?.set({ backend: backendId, model });
        preparing.get(taskId)?.end();
        preparing.delete(taskId);
      }),
    );
    // 대화에 쌓인 양. 단계 사이에 늘어난 만큼이 도구가 돌려준 글과 모델의 답이다
    const contexts = new Map<TaskId, number>();
    this.register(
      backends.onDidUse(({ taskId, agentId, backendId, model, tokens, cost, durationMs, firstChunkMs, wholeTurn, context }) => {
        if (context) contexts.set(taskId, context.used);
        if (durationMs === null) return;
        telemetry.flows
          .within(agentFlow(taskId))
          .start('agent.model', { at: Date.now() - durationMs, attributes: { backend: backendId, model, helper: agentId !== 'main', first_chunk_ms: firstChunkMs, input_tokens: tokens?.input, output_tokens: tokens?.output, cached_tokens: tokens?.cached, reasoning_tokens: tokens?.reasoning, cost, context_tokens: agentId === 'main' ? contexts.get(taskId) : undefined, whole_turn: wholeTurn || undefined } })
          .end();
      }),
    );
    this.register(
      tasks.onDidEnd(({ taskId, how }) => {
        contexts.delete(taskId);
        const key = agentFlow(taskId);
        const unfinished = preparing.get(taskId);
        preparing.delete(taskId);
        unfinished?.fail(new AppError(how === 'stopped' ? 'cancelled' : 'io_error', '에이전트에게 가기 전에 끝났습니다'));
        telemetry.flows.get(key)?.set({ how, launched: unfinished === undefined });
        if (how === 'failed' || how === 'cut') telemetry.flows.fail(key, new AppError('io_error', '에이전트의 일이 끝까지 가지 못했습니다'));
        else telemetry.flows.finish(key);
      }),
    );
  }
}
hostContributions.register('agentMeter', AgentMeter, [ITelemetryService, IAgentBackendHostService, ITaskHostService]);
