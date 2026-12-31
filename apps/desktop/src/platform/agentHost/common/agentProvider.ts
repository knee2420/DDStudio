import type { Addition, AgentId, Answer, Ask, CommandInfo, ImageId, JobInfo, MarkAnswer, Progress, TaskRequest } from 'contracts';
import type { BackendLaunch, BackendReport, BackendUse } from '../../agentBackends/common/agentBackends';
import type { QuickAnswer } from '../../quickAsk/common/quickAsk';
import type { TraceBody } from '../../agentTrace/common/agentTrace';
import type { HistoryMessage } from './agentHost';
import type { ConnectSteps } from './hostProtocol';
import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';

/** 에이전트가 하는 말. 누구의 몇 번째 말인지는 받는 쪽이 붙인다 */
export type AgentSaying = Pick<Progress, 'kind'> & Partial<Pick<Progress, 'text' | 'todos' | 'claimIds' | 'evaluationId' | 'targets'>> & { agentId?: AgentId };

/** 맡은 일 하나에서 바깥과 닿는 길. agent-harness는 이것만 알면 된다 */
export interface AgentTask {
  readonly request: TaskRequest;
  /** 이 일을 돌리는 연결. 끝날 때까지 바뀌지 않는다 */
  readonly backend: BackendLaunch;
  /** 앞에 오간 말. 오래된 것이 앞 */
  readonly history: readonly HistoryMessage[];
  /** 사람이 멈추면 켜진다. 켜진 뒤에 부르는 것은 모두 `cancelled`다 */
  readonly signal: AbortSignal;
  /** 보조의 차례가 올 때까지 기다린다. 부른 뒤, 돌리기 전에 한 번 */
  beginHelper(agentId: AgentId): Promise<void>;
  /** 사람이 그 보조만 멈추면 켜진다 */
  signalOf(agentId: AgentId): AbortSignal;
  /** 이 일에서 부를 수 있는 command */
  commands(): Promise<readonly CommandInfo[]>;
  /** 실패는 `AppError`로 던진다. code와 hint를 모델에게 그대로 보여도 된다. 비우면 맨 위 에이전트가 부른 것 */
  execute(command: string, input: Record<string, unknown>, options?: { agentId?: AgentId; signal?: AbortSignal }): Promise<Record<string, unknown>>;
  /** 도구가 돌려준 그림. png를 base64로, 모델이 보기에 알맞은 크기로 준다 */
  image(imageId: ImageId): Promise<string>;
  say(saying: AgentSaying): void;
  /** 모델을 한 번 부를 때마다 쓴 양을 알린다 */
  use(use: Omit<BackendUse, 'taskId' | 'agentId' | 'backendId'> & { agentId?: AgentId }): void;
  /** 바깥 에이전트를 켜서 대화를 열기까지 걸린 시간(ms) */
  connected(steps: ConnectSteps): void;
  /** 보낸 것과 돌아온 것의 원문을 남긴다. 남기지 않을 때는 null이다 */
  readonly trace: ((body: TraceBody) => void) | null;
  /** 앱의 command를 거치지 않는 일의 허락. 한도를 넘었을 때 */
  requestApproval(ask: Omit<Ask, 'askId' | 'taskId'>): Promise<Answer>;
  /** 그사이 사람이 더한 말과 표시에 한 답. 도구를 하나 마칠 때마다 받는다. 받으면 비워진다 */
  takeAdditions(): Addition[];
  takeMarkAnswers(): MarkAnswer[];
  /** 뒤에서 도는 일의 다음 소식, 또는 사람이 더한 말. 도구가 바로 끝나지 않을 때 기다린다 */
  nextWake(options?: { agentId?: AgentId; signal?: AbortSignal }): Promise<{ job: JobInfo | null }>;
}

/**
 * 에이전트를 돌리는 쪽. 하네스나 모델마다 하나씩 등록한다.
 * `run`이 끝나면 다 된 것이고, 던지면 실패다. 멈추면 하던 것을 그치고 돌아온다
 */
export interface AgentProvider {
  readonly id: string;
  run(task: AgentTask): Promise<void>;
  /** 일은 시키지 않고 이어지는지만 본다. 안 되면 던진다 */
  inspect?(launch: BackendLaunch, signal: AbortSignal): Promise<BackendReport>;
  /** 계정 로그인을 진행하고 갱신된 상태를 돌려준다 */
  signIn?(launch: BackendLaunch, methodId: string, signal: AbortSignal): Promise<BackendReport>;
  /** 계정 연동을 해제하고 상태를 돌려준다 */
  signOut?(launch: BackendLaunch, signal: AbortSignal): Promise<BackendReport>;
  /** 도구 없이 한 번 묻고 답을 글로 받는다. 못 하는 쪽은 비운다 */
  answer?(launch: BackendLaunch, question: { instruction: string; prompt: string }, signal: AbortSignal): Promise<QuickAnswer>;
}

const providers = new Map<string, AgentProvider>();
export function registerAgentProvider(provider: AgentProvider): IDisposable {
  if (providers.has(provider.id)) throw new Error(`이미 있는 이름입니다: ${provider.id}`);
  providers.set(provider.id, provider);
  return toDisposable(() => providers.delete(provider.id));
}
export const getAgentProvider = (id: string): AgentProvider | undefined => providers.get(id);
