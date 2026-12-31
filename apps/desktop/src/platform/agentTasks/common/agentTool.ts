import type { ActivityItem, ActivityStatus, AgentId, Answer, Ask, CallId, CommandInfo, Target, TaskId, Uri } from 'contracts';
import { z } from 'zod';
import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import type { Feature } from '../../entitlement/common/features';
import type { ServicesAccessor } from '../../instantiation/common/instantiation';
import type { TaskState } from './agentTasks';
import type { ToolScope } from './toolScope';

/** 하는 동안 줄에 보일 것 */
export interface ToolProgress {
  text?: string;
  stage?: string | null;
  done?: number | null;
  total?: number | null;
  items?: ActivityItem[];
  target?: Target | null;
}

/** 부탁 하나. 도구는 이것으로 묻고, 알리고, 범위를 확인한다 */
export interface ToolCall {
  readonly taskId: TaskId;
  readonly agentId: AgentId;
  readonly callId: CallId;
  readonly signal: AbortSignal;
  readonly state: TaskState;
  readonly scope: ToolScope;
  /** 하는 중의 모습을 고친다. 끝난 뒤의 모습은 `say.done`이 정한다 */
  report(progress: ToolProgress): void;
  /** 뒤에서 도는 일을 오래 기다릴 때. 그동안 다른 에이전트가 일한다 */
  rest<T>(doing: string, work: () => Promise<T>): Promise<T>;
  /** 끝났을 때의 상태. 일부만 됐으면 `partial`. 정하지 않으면 `done` */
  finishAs(status: Extract<ActivityStatus, 'partial' | 'skipped' | 'blocked'>, reason?: string): void;
  /** 이 일 안에서 새로 만든 파일은 그 뒤 읽기·고치기 범위로 바로 이어 쓴다 */
  markCreated(uri: Uri): void;
  /** 사람에게 묻고 기다린다 */
  ask(ask: Omit<Ask, 'askId' | 'taskId'>, subject?: string): Promise<Answer>;
  /** 허락받지 않은 것이면 묻는다. 안 된다고 하면 `denied` */
  requireGrant(subject: string, question: { text: string; why: string; /** 「항상 허용」을 둘지. 볼 때마다 내용이 다르면 두지 않는다. 기본은 둔다 */ canAlways?: boolean; /** 앞의 허락을 잇지 않고 매번 묻는다 */ everyTime?: boolean }): Promise<void>;
}

type Say<Args extends unknown[]> = string | ((...args: Args) => string);

/** 에이전트가 부를 수 있는 command 하나. 등록하면 검사, 기록, 보이기는 따라온다 */
export interface AgentTool<I extends z.ZodRawShape = z.ZodRawShape, O extends z.ZodRawShape = z.ZodRawShape> {
  /** 스펙 문서의 이름에서 `command.`을 뺀 것 */
  id: string;
  title: string;
  /** 에이전트에게 하는 설명 */
  description: string;
  input: I;
  output: O;
  /** 읽기, 기록하기, 문서 고치기, 웹 */
  access: CommandInfo['access'];
  long?: boolean;
  /** 띄울 말. 하는 중과 끝 */
  say: { doing: Say<[input: z.output<z.ZodObject<I>>]>; done: Say<[output: z.output<z.ZodObject<O>>, input: z.output<z.ZodObject<I>>]> };
  /** 줄을 누르면 갈 곳 */
  target?: (input: z.output<z.ZodObject<I>>) => Target | null;
  /** 줄을 만들지 않는다. 표시처럼 그 자체가 보이는 것일 때 */
  quiet?: boolean;
  /** 요금제로 가르는 기능의 이름표. 안 되면 에이전트에게 보이지도 않는다 */
  feature?: Feature;
  /** 잴 때 함께 남길 종류와 개수. 글과 이름은 넣지 않는다 */
  gauge?: (input: z.output<z.ZodObject<I>>) => Readonly<Record<string, string | number>>;
  run(accessor: ServicesAccessor, input: z.output<z.ZodObject<I>>, call: ToolCall): Promise<z.input<z.ZodObject<O>>>;
}

const tools = new Map<string, AgentTool<any, any>>();
export function registerAgentTool<I extends z.ZodRawShape, O extends z.ZodRawShape>(tool: AgentTool<I, O>): IDisposable {
  if (tools.has(tool.id)) throw new Error(`이미 있는 도구입니다: ${tool.id}`);
  tools.set(tool.id, tool);
  return toDisposable(() => tools.delete(tool.id));
}
export const getAgentTool = (id: string): AgentTool | undefined => tools.get(id);
export const getAgentTools = (): readonly AgentTool[] => [...tools.values()];

const sayText = (say: Say<never[]>): string => (typeof say === 'string' ? say : '');
export const toCommandInfo = ({ id, title, description, input, output, access, long = false, say }: AgentTool): CommandInfo => ({
  id,
  title,
  description,
  inputSchema: z.toJSONSchema(z.object(input), { io: 'input', unrepresentable: 'any' }),
  outputSchema: z.toJSONSchema(z.object(output), { unrepresentable: 'any' }),
  callers: ['agent'],
  access,
  long,
  when: null,
  say: { doing: sayText(say.doing), done: sayText(say.done) },
});
