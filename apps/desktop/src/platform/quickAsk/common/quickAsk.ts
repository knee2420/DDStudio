import { z } from 'zod';
import { BackendLaunch, Tokens } from '../../agentBackends/common/agentBackends';
import { FEATURES, type Feature } from '../../entitlement/common/features';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineRequest } from '../../ipc/common/ipc';

// 모델에게 한 번 묻고 답을 글로 받는 길. 도구를 쓰거나 문서를 고치는 일은 여기로 오지 않는다(그것은 `agentTasks`)

const Question = {
  /** 역할과 답의 모양 */
  instruction: z.string(),
  prompt: z.string().min(1),
};
/** 화면이 workbench 본체에게. 로그인, 요금제, 고른 연결을 모두 지난다 */
export const AskModel = defineRequest('workbench.quickAsk.ask', { feature: z.enum(Object.keys(FEATURES) as [Feature, ...Feature[]]), ...Question }, { text: z.string() });

/** 물어본 답과 쓴 양 */
export const QuickAnswer = z.object({ text: z.string(), tokens: Tokens.nullable().default(null), cost: z.number().nullable().default(null), durationMs: z.number() });
export type QuickAnswer = z.infer<typeof QuickAnswer>;
/** workbench 본체가 agent 본체에게 */
export const AnswerQuestion = defineRequest('agentHost.answerQuestion', { launch: BackendLaunch, ...Question }, { answer: QuickAnswer });

export const IQuickAskService = createServiceIdentifier<IQuickAskService>('quickAskService');
export interface IQuickAskService {
  /** 멈추면 `cancelled`, 연결이 없으면 `needs_login`을 던진다 */
  ask(question: { feature: Feature; instruction: string; prompt: string }, signal?: AbortSignal): Promise<string>;
}
