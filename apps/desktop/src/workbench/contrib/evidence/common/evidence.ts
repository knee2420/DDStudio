import { Claim, ExcerptCard, Verdict, type ClaimId, type SourceId, type TaskId, type Uri } from 'contracts';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export const EVIDENCE_VIEW = 'evidence';
/** 주장 하나를 화면에서 고른다. 그 근거가 옆에 열린다 */
export const ShowClaim = defineCommand<{ claimId: ClaimId }>('evidence.showClaim');

export const IEvidenceHostService = createServiceIdentifier<IEvidenceHostService>('evidenceHostService');
/** 주장, 판정, 발췌 카드 */
export interface IEvidenceHostService {
  claims(filter: { uri?: Uri; taskId?: TaskId }): Promise<Claim[]>;
  getClaims(ids: readonly ClaimId[]): Promise<Claim[]>;
  putClaims(claims: readonly Claim[]): Promise<void>;
  verdictsOf(claimIds: readonly ClaimId[]): Promise<Verdict[]>;
  putVerdict(verdict: Verdict): Promise<void>;
  cardsOf(sourceId: SourceId): Promise<ExcerptCard[]>;
  getCards(ids: readonly string[]): Promise<ExcerptCard[]>;
  putCards(cards: readonly ExcerptCard[]): Promise<void>;
  /** 검사에 떨어진 횟수를 하나 올리고 돌려준다 */
  countFailure(claimId: ClaimId): number;
}

export const VERDICTS = {
  supported: { label: '뒷받침됨', sign: '✓', tone: 'success' },
  partial: { label: '일부만 맞음', sign: '△', tone: 'warning' },
  opposed: { label: '반대됨', sign: '✕', tone: 'danger' },
  conflicting: { label: '자료끼리 다름', sign: '≠', tone: 'warning' },
  not_found: { label: '못 찾음', sign: '?', tone: 'muted' },
  not_viewed: { label: '원문 못 봄', sign: '–', tone: 'muted' },
} as const satisfies Record<Verdict['result'], { label: string; /** 좁은 여백에 놓을 때 */ sign: string; tone: 'success' | 'warning' | 'danger' | 'muted' }>;
