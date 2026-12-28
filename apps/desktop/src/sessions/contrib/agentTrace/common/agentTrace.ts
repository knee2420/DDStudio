import { defineCommand } from '../../../../platform/commands/common/commands';

export const AGENT_TRACE_PANEL = 'agentTrace';
/** 모델에 보낸 것과 돌아온 것을 보는 탭. 개발 중에만 쓴다 */
export const OpenAgentTrace = defineCommand('agent.openTrace');
