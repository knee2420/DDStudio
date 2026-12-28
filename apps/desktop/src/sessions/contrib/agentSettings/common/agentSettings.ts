import type { BackendInfo } from '../../../../platform/agentBackends/common/agentBackends';
import { defineCommand } from '../../../../platform/commands/common/commands';

/** 무엇으로 에이전트를 돌릴지 고르는 탭 */
export const OpenAgentSettings = defineCommand('agent.openSettings');

export type BackendCondition = 'ready' | 'connected' | 'missing' | 'failed';
/** 지금 쓸 수 있는지. 확인하지 않은 것을 이어졌다고 하지 않는다 */
export function conditionOf({ missing, check }: Pick<BackendInfo, 'missing' | 'check'>): { condition: BackendCondition; text: string } {
  if (missing.length > 0) return { condition: 'missing', text: `${missing.join(', ')} 없음` };
  if (check === null) return { condition: 'ready', text: '확인 전' };
  return check.ok ? { condition: 'connected', text: '이어짐' } : { condition: 'failed', text: '이어지지 않음' };
}
