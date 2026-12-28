import type { Uri } from 'contracts';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 에이전트가 항목을 부분 선택(partial) · 보고 있는지(context) · 지금 다루는 중인지(active) */
export type AgentPresence = 'partial' | 'context' | 'active';

const AGENT_RANK: Readonly<Record<AgentPresence, number>> = { partial: 1, context: 2, active: 3 };

/** 파일 탐색기 줄의 표시. 무엇을 뜻하는지는 낸 쪽만 안다 */
export interface FileDecoration {
  tone?: 'success' | 'warning' | 'danger' | 'info';
  /** 줄 끝의 한 글자 */
  letter?: string;
  label?: string;
  /** 줄 끝의 개수나 짧은 말 */
  badge?: string;
  /** 파일 탐색기 줄의 에이전트 상태. 폴더 점 계산에서는 제외된다 */
  agent?: AgentPresence;
  /** true면 이 폴더 아래의 하위 항목에도 에이전트 표시를 상속한다 */
  agentInherit?: boolean;
  agentLabel?: string;
}
export type FileDecorations = ReadonlyMap<Uri, FileDecoration>;

const joinLabel = (top?: string, below?: string): string | undefined =>
  top && below ? `${top} · ${below}` : (top ?? below);

/** 두 표시를 항목별로 합친다. 위쪽(own)에 없는 항목은 아래쪽(below)을 그대로 둔다 */
export function mergeDecoration(below: FileDecoration, own: FileDecoration): FileDecoration {
  const next: FileDecoration = { ...below };
  if (own.tone !== undefined) next.tone = own.tone;
  if (own.letter !== undefined) next.letter = own.letter;
  if (own.badge !== undefined) next.badge = own.badge;
  const label = joinLabel(own.label, below.label);
  if (label !== undefined) next.label = label;
  if (own.agent !== undefined) {
    next.agent = below.agent === undefined || AGENT_RANK[own.agent] >= AGENT_RANK[below.agent] ? own.agent : below.agent;
  }
  if (own.agentInherit || below.agentInherit) next.agentInherit = true;
  const agentLabel = joinLabel(own.agentLabel, below.agentLabel);
  if (agentLabel !== undefined) next.agentLabel = agentLabel;
  return next;
}

/** 여러 기능이 낸 파일 탐색기 표시를 모은다. 파일 목록은 누가 냈는지 모른다 */
export const IDecorationsService = createServiceIdentifier<IDecorationsService>('decorationsService');
export interface IDecorationsService {
  readonly decorations: IObservable<FileDecorations>;
  /** 한 파일에 여럿이면 order가 큰 것의 항목을 쓰고, 설명은 모두 잇는다 */
  addProvider(provider: IObservable<FileDecorations>, order: number): IDisposable;
}
