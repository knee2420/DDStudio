import { ContextKey } from '../../platform/contextkey/common/contextkey';

/** 보고 있는 대화의 에이전트가 일하는 중인지 */
export const AgentRunningKey = new ContextKey('agentRunning', false);
