import { Pressable } from 'design-kit/core/inputs/pressable';
import type { Claim } from 'contracts';
import { useEffect, useMemo } from 'react';
import { setHighlight } from '../../../../base/browser/highlights';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useAnchorPlaces } from '../../../../editor/browser/useAnchorRanges';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISourcesService } from '../../sources/common/sources';
import { ShowClaim, VERDICTS } from '../common/evidence';
import { activeClaim, claimsOf, type ClaimRow } from './evidenceState';

export const badgeOf = ({ claim, verdict }: ClaimRow): { label: string; sign: string; tone: 'success' | 'warning' | 'danger' | 'muted' } =>
  verdict ? VERDICTS[verdict.result] : claim.state === 'given_up' ? { label: '판정 못 함', sign: '–', tone: 'muted' } : { label: '찾는 중', sign: '…', tone: 'muted' };

/** 문장 옆의 「근거」 표시. 누르면 견준 것이 오른쪽에 나온다 */
export function EvidenceBadge({ model, view }: DocumentLayerProps) {
  const commands = useService(ICommandService);
  const rows = useObservable(claimsOf(useService(ISourcesService), model.uri));
  const active = useObservable(activeClaim);
  const needed = useMemo(() => rows.filter(({ claim }) => claim.needs), [rows]);
  const anchors = useMemo(() => needed.map(({ claim }: { claim: Claim }) => claim.target.anchor), [needed]);
  const places = useAnchorPlaces(view, anchors);
  const placed = needed.flatMap((row, index) => (places[index] ? [{ row, place: places[index] }] : []));
  useEffect(() => {
    const highlight = setHighlight('app-claim', view, placed.filter(({ row }) => row.claim.claimId === active).map(({ place }) => place.range));
    return () => highlight.dispose();
  });
  // 한 문장에서 나온 주장은 한 줄에 나란히 놓는다
  const lines = Map.groupBy(placed, ({ place }) => Math.round(place.top));
  return [...lines].map(([top, own]) => (
    <div key={top} className="app-evidence" style={{ top }} onMouseDown={(event) => event.preventDefault()}>
      {own.map(({ row }) => {
        const { label, sign, tone } = badgeOf(row);
        const { claimId } = row.claim;
        return (
          <Pressable key={claimId} data-tone={tone} data-active={claimId === active || undefined} aria-label={`${label} · ${row.claim.text}`} title={`${label} · ${row.claim.text}`} onClick={() => commands.run(ShowClaim, { claimId })}>
            {sign}{row.marks.length > 0 && ` ${row.marks.length}`}
          </Pressable>
        );
      })}
    </div>
  ));
}
