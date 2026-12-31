import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import type { BackendInfo, BackendMeter, BackendModel, BackendPreset } from './agentBackends';

export interface BackendField {
  id: string;
  label: string;
  placeholder: string;
  required: boolean;
  /** 처음 값 */
  initial?: string;
}

/** 에이전트를 돌리는 방법 하나. 새 방법은 이것을 등록하고, agent 본체에 같은 `provider`를 등록하면 된다 */
export interface BackendDefinition {
  readonly id: string;
  readonly title: string;
  readonly kind: BackendInfo['kind'];
  readonly detail: string;
  readonly order: number;
  /** agent 본체에 등록한 이름 */
  readonly provider: string;
  readonly fields: readonly BackendField[];
  readonly secret: { readonly label: string; readonly required: boolean } | null;
  /** 확인하기 전에 보일 모델 */
  readonly models: readonly (BackendModel & { readonly price?: { readonly input: number; readonly output: number } })[];
  /** 선택 가능한 실행 후보 목록 (예: ACP 어댑터들) */
  readonly presets?: () => readonly BackendPreset[];
  /** 모델을 골라야 돌 수 있는지. 아니면 저쪽이 고른다 */
  readonly needsModel: boolean;
  /** 일을 시키지 않고 남은 양만 읽는다. 알려 주지 않으면 null, 읽지 못하면 던진다. 일하는 도중에 알려 주는 연결에는 없어도 된다 */
  readonly readQuota?: (context: { readonly fields: Readonly<Record<string, string>>; readonly workFolder: string; readonly signal: AbortSignal }) => Promise<readonly BackendMeter[] | null>;
}

const definitions = new Map<string, BackendDefinition>();
export function registerAgentBackend(definition: BackendDefinition): IDisposable {
  if (definitions.has(definition.id)) throw new Error(`이미 있는 연결입니다: ${definition.id}`);
  definitions.set(definition.id, definition);
  return toDisposable(() => definitions.delete(definition.id));
}
export const getAgentBackend = (id: string): BackendDefinition | undefined => definitions.get(id);
export const getAgentBackends = (): readonly BackendDefinition[] => [...definitions.values()].sort((a, b) => a.order - b.order);
