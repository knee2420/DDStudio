import type { BackendEffort } from '../../../../../platform/agentBackends/common/agentBackends';

/** 추론을 부탁할 수 있는 모델. 그렇지 않은 모델에 부탁하면 실패한다 */
export const canThink = (model: string): boolean => /^gemini-(?!1|2\.0)/.test(model);

export const GOOGLE_THINKING_EFFORTS: readonly BackendEffort[] = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];
