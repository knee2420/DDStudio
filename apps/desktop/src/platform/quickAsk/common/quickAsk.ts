import { Target, type Anchor, type Uri } from 'contracts';
import { z } from 'zod';
import type { Event } from '../../../base/common/event';
import { createId } from '../../../base/common/ids';
import type { IDisposable } from '../../../base/common/lifecycle';
import { baseName, withoutExtension } from '../../../base/common/path';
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
export const AskModel = defineRequest('workbench.quickAsk.ask', { feature: z.enum(Object.keys(FEATURES) as [Feature, ...Feature[]]), ...Question }, { text: z.string() }, { feature: ({ feature }) => feature });

/** 물어본 답과 쓴 양 */
export const QuickAnswer = z.object({ text: z.string(), tokens: Tokens.nullable().default(null), cost: z.number().nullable().default(null), durationMs: z.number() });
export type QuickAnswer = z.infer<typeof QuickAnswer>;
/** workbench 본체가 agent 본체에게 */
export const AnswerQuestion = defineRequest('agentHost.answerQuestion', { launch: BackendLaunch, ...Question }, { answer: QuickAnswer });

/**
 * 사람이 시켜서 모델에게 묻는 일의 종류. 대화를 거치지 않아도 「작업」에 모두 보인다.
 * 커서가 멈출 때마다 저절로 짓는 제안은 시킨 일이 아니므로 여기에 없다
 */
export const ASKED_WORKS = {
  'ask.edit': { label: 'AI 편집', feature: 'ai.inline' },
  'ask.continue': { label: '이어 쓰기', feature: 'ai.inline' },
  'ask.bullets': { label: '영역 메모', feature: 'ai.inline' },
  'ask.review': { label: 'AI 검토', feature: 'ai.review' },
  'ask.comment': { label: '댓글', feature: 'comments' },
  'ask.summary': { label: '자료 요약', feature: 'reader' },
} as const satisfies Record<string, { label: string; feature: Feature }>;
export type AskedWorkKind = keyof typeof ASKED_WORKS;
const WorkId = z.string().min(1);
const WORK_ID = 'work';
export const createWorkId = (): string => createId(WORK_ID);
/** 에이전트에게 맡긴 일이 아니라 문서에서 바로 시킨 일의 번호인지 */
export const isWorkId = (id: string): boolean => id.startsWith(`${WORK_ID}_`);

/** 일이 끝날 때까지 답하지 않는다. 「작업」에서 멈추면 `cancelled`로 끝나고, 부탁을 거두면 그 일도 멈춘다 */
export const HoldAskedWork = defineRequest('workbench.askedWork.hold', { workId: WorkId, kind: z.enum(Object.keys(ASKED_WORKS) as [AskedWorkKind, ...AskedWorkKind[]]), title: z.string().min(1), places: z.array(Target), sessionId: z.string().nullable().default(null) });
export const EndAskedWork = defineRequest('workbench.askedWork.end', { workId: WorkId, isDone: z.boolean(), summary: z.string(), places: z.array(Target).nullable().default(null) });
/** 시킨 자리. 앞의 것부터 찾아본다. 다른 작업 폴더에서 시킨 것이면 비어 있다 */
export const GetAskedPlaces = defineRequest('workbench.askedWork.places', { jobId: z.string() }, { places: z.array(Target) });

/** 문서의 어디에서 시켰는지. 자리가 없으면 문서만 */
export const askedIn = (uri: Uri, anchor: Anchor | null): Target => ({ uri, sourceId: null, snapshotId: null, anchor, label: withoutExtension(baseName(uri)) });

export interface AskedWork<T> {
  kind: AskedWorkKind;
  /** 무엇을 시켰는지. 첫 줄만 쓴다 */
  title: string;
  /** 어디에서 시켰는지 */
  places?: Target[];
  /** 같은 이름으로 다시 시키면 앞의 세션에 이어진다. 비우면 시킬 때마다 새 세션이다 */
  session?: string;
  /** 고른 글 */
  quote?: string;
  /** 끝난 뒤 보일 말. 글이 바뀌었으면 새 글의 자리도. answer는 세션에 남길 답 전체 */
  ended?(value: T): { summary?: string; places?: Target[]; answer?: string };
}
/** 끝난 모습. 실패하면 answer에 까닭이 있다 */
export interface AskedWorkEnd {
  how: 'done' | 'failed' | 'stopped';
  answer: string;
}
/** 지금 막 시킨 일. 세션으로 이어 가는 쪽이 본다 */
export interface StartedWork extends Pick<AskedWork<never>, 'kind' | 'title' | 'session' | 'quote'> {
  workId: string;
  places: readonly Target[];
  /** 실패해도 던지지 않는다 */
  ended: Promise<AskedWorkEnd>;
  stop(): void;
}

export const IQuickAskService = createServiceIdentifier<IQuickAskService>('quickAskService');
export interface IQuickAskService {
  /** 멈추면 `cancelled`, 연결이 없으면 `needs_login`을 던진다 */
  ask(question: { feature: Feature; instruction: string; prompt: string }, signal?: AbortSignal): Promise<string>;
  /** 사람이 시킨 일 하나를 「작업」에 보이며 한다. 안에서 여러 번 물어도 한 줄이다. run은 받은 signal을 따라야 거기서도 멈춘다 */
  work<T>(work: AskedWork<T>, run: (signal: AbortSignal, workId: string) => Promise<T>, signal?: AbortSignal): Promise<T>;
  /** 시킨 일마다 어느 세션의 것인지 답한다. 하나만 둘 수 있다 */
  followWorks(follow: (work: StartedWork) => string | null): IDisposable;
  /** 답을 다른 자리에 넣었다. 시킨 자리가 아니라 넣은 글을 가리켜야 이어서 고칠 수 있다 */
  moved(workId: string, place: Target): void;
  readonly onDidMove: Event<{ workId: string; place: Target }>;
}
