import type { Claim, Mark, Uri, Verdict } from 'contracts';
import { mapObservable, ObservableValue, type IObservable } from '../../../../base/common/observable';
import type { ISourcesService, SourceState } from '../../sources/common/sources';

export interface ClaimRow {
  claim: Claim;
  /** 마지막 판정 */
  verdict: Verdict | null;
  marks: readonly Mark[];
}
/** 지금 고른 주장 */
export const activeClaim = new ObservableValue<string | null>(null);

function toRows(state: SourceState | null): readonly ClaimRow[] {
  if (!state) return NONE;
  const marks = new Map(state.marks.map((mark) => [mark.markId, mark]));
  return state.claims.map((claim) => {
    const verdict = state.verdicts.findLast((each) => each.claimId === claim.claimId) ?? null;
    return { claim, verdict, marks: verdict?.markIds.flatMap((id) => marks.get(id) ?? []) ?? [] };
  });
}
const NONE: readonly ClaimRow[] = [];
const cache = new WeakMap<IObservable<SourceState | null>, IObservable<readonly ClaimRow[]>>();
/** 문서의 주장마다 판정과 근거 */
export function claimsOf(sources: ISourcesService, uri: Uri | null): IObservable<readonly ClaimRow[]> {
  const state = sources.stateOf({ uri, sourceId: null });
  let rows = cache.get(state);
  if (!rows) cache.set(state, (rows = mapObservable(state, toRows)));
  return rows;
}
