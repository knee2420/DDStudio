import { z } from 'zod';
import { ApprovalDecision, ApprovalRequest, CommandInfo, Progress, TaskRequest } from './agent';

/** 모양이 호환되지 않게 바뀔 때만 올린다. 선택 항목을 더하는 것은 올리지 않는다. */
export const PROTOCOL_VERSION = 3;

interface MethodSchema {
  input: z.ZodType;
  output: z.ZodType;
}

const nothing = z.null();
const path = z.object({ uri: z.string().min(1) });

/** 앱 → 에이전트 */
export const AgentClientMethods = {
  $invoke: { input: TaskRequest, output: z.object({ accepted: z.boolean() }) },
  $cancel: { input: z.object({ taskId: z.string().min(1) }), output: nothing },
  $acceptAction: { input: z.object({ taskId: z.string().min(1), seq: z.int().nonnegative(), accepted: z.boolean() }), output: nothing },
} satisfies Record<string, MethodSchema>;

/** 에이전트 → 앱. 파일은 이 통로로만 만진다. */
export const AgentHostMethods = {
  $handleProgress: { input: Progress, output: nothing },
  $requestApproval: { input: ApprovalRequest, output: ApprovalDecision },
  $readFile: { input: path, output: z.object({ content: z.string(), hash: z.string().min(1) }) },
  $readDirectory: { input: path, output: z.array(z.object({ name: z.string(), kind: z.enum(['file', 'directory']) })) },
  $parseDocument: { input: path, output: z.object({ markdown: z.string(), pageCount: z.int().positive().optional() }) },
  $getCommands: { input: z.object({}), output: z.array(CommandInfo) },
  $executeCommand: { input: z.object({ commandId: z.string().min(1), input: z.json() }), output: z.json() },
} satisfies Record<string, MethodSchema>;

/** 메서드 표에서 구현해야 할 인터페이스를 뽑는다. */
export type PortOf<M extends Record<string, MethodSchema>> = {
  [K in keyof M]: (input: z.output<M[K]['input']>) => Promise<z.output<M[K]['output']>>;
};
export type IAgentClientPort = PortOf<typeof AgentClientMethods>;
export type IAgentHostPort = PortOf<typeof AgentHostMethods>;
