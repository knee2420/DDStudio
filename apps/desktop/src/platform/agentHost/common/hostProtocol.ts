import { AgentId, CommandInfo, ImageId, JobInfo, TaskId } from 'contracts';
import { z } from 'zod';
import { BackendLaunch, BackendReport, BackendUse } from '../../agentBackends/common/agentBackends';
import { defineNotice, defineRequest } from '../../ipc/common/ipc';

// agent 본체와 workbench 본체가 주고받는 것

/** 에이전트가 앱에 무엇을 시키는 길은 이것 하나다. 권한과 범위를 보고, 실행하고, 화면에 알리는 일이 여기서 따라온다 */
export const ExecuteCommand = defineRequest(
  'host.executeCommand',
  { taskId: TaskId, agentId: AgentId, command: z.string().min(1), input: z.record(z.string(), z.unknown()) },
  { output: z.record(z.string(), z.unknown()) },
);
/** 도구가 돌려준 그림을 모델에게 보일 때 받아 간다. png를 base64로 */
export const ReadImage = defineRequest('host.readImage', { taskId: TaskId, imageId: ImageId }, { data: z.string() });
/** 그 일의 권한에 맞는 것만 온다 */
export const GetCommands = defineRequest('host.getCommands', { taskId: TaskId }, { commands: z.array(CommandInfo) });
/** 뒤에서 돌던 일이 끝났거나 정할 것이 생겼다. 내용은 `job.read`로 받아 간다 */
export const NotifyAgent = defineNotice('host.notifyAgent', { taskId: TaskId, agentId: AgentId, job: JobInfo });

/** 일을 시작할 때마다 받는다. 차례가 올 때까지 답하지 않는다. 고른 연결이 없으면 null. 키가 들어 있으니 남기거나 화면에 보내지 않는다 */
export const LaunchBackend = defineRequest('host.launchBackend', { taskId: TaskId, /** 이번에 도는 것의 번호. 끝났다고 할 때 함께 준다 */ runId: z.string() }, { launch: BackendLaunch.nullable(), /** 오간 원문을 남길지 */ trace: z.boolean() });
/** 다른 에이전트들이 일하고 있어 줄을 섰다 */
export const AgentQueued = defineNotice('host.agentQueued', { taskId: TaskId });
/** 끝나기 바로 앞에 보낸다. 마지막 답의 첫 줄이나 실패한 까닭. 「작업」의 줄에 보인다 */
export const AgentResult = defineNotice('host.agentResult', { taskId: TaskId, runId: z.string(), text: z.string() });
/** 다 마쳤다. 화면이 사라졌어도 workbench 본체가 끝을 안다 */
export const AgentEnded = defineNotice('host.agentEnded', { taskId: TaskId, runId: z.string(), how: z.enum(['done', 'stopped', 'failed']) });
/** 「작업」에서 멈추라고 했다 */
export const StopAgent = defineNotice('host.stopAgent', { taskId: TaskId, agentId: AgentId });
/** 보조의 차례를 기다린다. 끝은 `agent.finish`로 알린다 */
export const BeginHelper = defineRequest('host.beginHelper', { taskId: TaskId, agentId: AgentId });
/** 사람이나 뒤의 일을 기다리는 동안 자리를 내놓는다 */
export const LeaveSeat = defineRequest('host.leaveSeat', { taskId: TaskId, agentId: AgentId, question: z.string().nullable() }, { token: z.string() });
/** 자리를 다시 잡은 뒤에 답한다 */
export const TakeSeat = defineRequest('host.takeSeat', { token: z.string() });
/** 한 줄이 `TraceEntry` 하나 */
export const AppendTrace = defineNotice('host.appendTrace', { taskId: TaskId, line: z.string() });
export const ReportUse = defineNotice('host.reportUse', { use: BackendUse });
/** 바깥 에이전트를 켜는 단계마다 걸린 시간(ms). launch 프로그램 켜기 · greet 인사 · session 대화 열기 */
export const ConnectSteps = z.object({ launch: z.number().optional(), greet: z.number().optional(), session: z.number().optional() });
export type ConnectSteps = z.infer<typeof ConnectSteps>;
export const ReportConnect = defineNotice('host.reportConnect', { taskId: TaskId, steps: ConnectSteps });
/** workbench 본체가 agent 본체에게. 이어지는지만 본다 */
export const InspectBackend = defineRequest('agentHost.inspectBackend', { launch: BackendLaunch }, { report: BackendReport });
export const SignInAgentBackend = defineRequest('agentHost.signInBackend', { launch: BackendLaunch, methodId: z.string() }, { report: BackendReport });
export const SignOutAgentBackend = defineRequest('agentHost.signOutBackend', { launch: BackendLaunch }, { report: BackendReport });
