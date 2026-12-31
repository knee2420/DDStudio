import { TaskId } from 'contracts';
import { z } from 'zod';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineRequest } from '../../ipc/common/ipc';

// 에이전트가 맞게 도는지 살피려고 남기는 원문. 문서의 글이 그대로 들어 있어 개발 중에만, 이 컴퓨터에만 남긴다

/** 지시문을 이루는 조각 하나 */
export const InstructionPart = z.object({ source: z.enum(['pack', 'task', 'workspace']), name: z.string(), text: z.string() });
export type InstructionPart = z.infer<typeof InstructionPart>;

const TraceBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('begin'), request: z.unknown() }),
  /** 고른 연결로 에이전트를 부른다. 이것이 없으면 에이전트에게 가기 전에 끝난 것이다 */
  z.object({ kind: z.literal('launch'), backendId: z.string(), provider: z.string(), model: z.string().nullable() }),
  /** 모델에게 한 번 맡기기 직전. 무엇을 어떻게 이어 붙였는지 */
  z.object({
    kind: z.literal('turn'),
    agentId: z.string(),
    turn: z.number(),
    recipe: z.string(),
    parts: z.array(InstructionPart),
    history: z.array(z.object({ role: z.string(), text: z.string() })),
    prompt: z.string(),
    tools: z.array(z.object({ name: z.string(), description: z.string(), effect: z.string() })),
  }),
  /** 모델 쪽과 오간 원문 */
  z.object({ kind: z.literal('exchange'), agentId: z.string(), turn: z.number(), direction: z.enum(['sent', 'received']), channel: z.enum(['http', 'adk', 'acp', 'mcp']), name: z.string(), body: z.unknown() }),
  /** 우리가 정말로 실행한 도구. 모델이 받은 것과 견준다 */
  z.object({ kind: z.literal('tool'), agentId: z.string(), turn: z.number(), name: z.string(), access: z.string(), input: z.unknown(), ok: z.boolean(), output: z.unknown(), error: z.string().nullable(), durationMs: z.number() }),
  /** 도는 중에 전하려고 넣은 말 */
  z.object({ kind: z.literal('steer'), agentId: z.string(), turn: z.number(), text: z.string() }),
  z.object({ kind: z.literal('turnEnd'), agentId: z.string(), turn: z.number(), error: z.string().nullable() }),
  z.object({ kind: z.literal('end'), how: z.enum(['done', 'stopped', 'failed', 'cut']) }),
  /** 너무 커서 여기부터 남기지 않았다 */
  z.object({ kind: z.literal('full') }),
]);
export type TraceBody = z.infer<typeof TraceBody>;
export const TraceEntry = z.object({ at: z.number() }).and(TraceBody);
export type TraceEntry = z.infer<typeof TraceEntry>;

/** 그림의 원문은 길기만 하고 읽을 수 없다 */
const withoutImages = (_key: string, value: unknown) => (typeof value === 'string' && value.length > 1_000 && /^(data:image\/|iVBOR)/.test(value) ? `(그림 ${value.length}자)` : value);

/** 한 줄로 적는다. 뒤에 바뀌는 값도 있어 그 자리에서 글로 만든다. 키는 어디에 섞여 있어도 가린다 */
export function toTraceLine(body: TraceBody, secret: string | null, at = Date.now()): string {
  const line = JSON.stringify({ at, ...body }, withoutImages);
  return secret ? line.replaceAll(JSON.stringify(secret).slice(1, -1), '***') : line;
}
/** 앱이 갑자기 꺼져 잘린 줄은 넘어간다 */
export function parseTrace(text: string): TraceEntry[] {
  return text.split('\n').flatMap((line) => {
    try {
      return [TraceEntry.parse(JSON.parse(line))];
    } catch {
      return [];
    }
  });
}

export const TraceInfo = z.object({ traceId: z.string(), taskId: TaskId, at: z.number(), size: z.number(), prompt: z.string() });
export type TraceInfo = z.infer<typeof TraceInfo>;
/** 새것이 앞. null이면 남기지 않는 중이다 */
export const ListTraces = defineRequest('workbench.agentTrace.list', {}, { traces: z.array(TraceInfo).nullable() });
/** 파일에 적힌 그대로 */
export const ReadTrace = defineRequest('workbench.agentTrace.read', { traceId: z.string() }, { text: z.string() });

export const IAgentTraceHostService = createServiceIdentifier<IAgentTraceHostService>('agentTraceHostService');
export interface IAgentTraceHostService {
  readonly enabled: boolean;
  append(taskId: TaskId, line: string): void;
}
