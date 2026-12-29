import type { Citation, CitationId } from 'contracts';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { RecordRepo } from 'local-store';
import type { RecordStore } from '../../../../platform/storage/node/recordStore';

export interface ScholarAnswer { citations: Citation[]; failed: { provider: string; reason: string }[] }

/** 본체의 인용. 화면과 에이전트가 함께 쓴다 */
export const ICitationHostService = createServiceIdentifier<ICitationHostService>('citationHostService');
export interface ICitationHostService {
  readonly store: RecordStore<Citation, RecordRepo<'citations'>>;
  /** 바깥으로 나가는 것은 찾는 말뿐이다 */
  search(query: { query: string; openAccessOnly: boolean }, signal?: AbortSignal): Promise<ScholarAnswer>;
  /** 찾았거나 이미 담은 것을 담는다. 같은 자료가 있으면 그것에 채워 넣는다. 본 적 없는 번호면 던진다 */
  attach(ids: readonly CitationId[]): Promise<Citation[]>;
}
