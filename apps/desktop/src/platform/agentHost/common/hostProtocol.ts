import { AgentId, CommandInfo, JobInfo, TaskId } from 'contracts';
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
/** 그 일의 권한에 맞는 것만 온다 */
export const GetCommands = defineRequest('host.getCommands', { taskId: TaskId }, { commands: z.array(CommandInfo) });
/** 뒤에서 돌던 일이 끝났거나 정할 것이 생겼다. 내용은 `job.read`로 받아 간다 */
export const NotifyAgent = defineNotice('host.notifyAgent', { taskId: TaskId, agentId: AgentId, job: JobInfo });

/** 일을 시작할 때마다 받는다. 고른 연결이 없으면 null. 키가 들어 있으니 남기거나 화면에 보내지 않는다 */
export const LaunchBackend = defineRequest('host.launchBackend', { taskId: TaskId }, { launch: BackendLaunch.nullable(), /** 오간 원문을 남길지 */ trace: z.boolean() });
/** 한 줄이 `TraceEntry` 하나 */
export const AppendTrace = defineNotice('host.appendTrace', { taskId: TaskId, line: z.string() });
export const ReportUse = defineNotice('host.reportUse', { use: BackendUse });
/** workbench 본체가 agent 본체에게. 이어지는지만 본다 */
export const InspectBackend = defineRequest('agentHost.inspectBackend', { launch: BackendLaunch }, { report: BackendReport });
