import type { CompareItem } from 'contracts';
import { IEvidenceHostService, VERDICTS } from '../../../../../workbench/contrib/evidence/common/evidence';
import { registerCompareMethod } from '../../common/compareMethod';
import { chosenClaims } from './chosenClaims';

registerCompareMethod({
  id: 'claims.coverage',
  title: '판정 안 한 주장 세기',
  needs: ['주장'],
  counts: ['주장', '근거 필요', '판정함', '아직', ...Object.values(VERDICTS).map(({ label }) => label)],
  show: 'table',
  refs: { kinds: ['document', 'claim'], optional: true },
  options: {},
  async run(accessor, { refs }, call) {
    const claims = await chosenClaims(accessor, refs, call);
    const needed = claims.filter((claim) => claim.needs);
    const latest = new Map((await accessor.get(IEvidenceHostService).verdictsOf(needed.map((claim) => claim.claimId))).map((verdict) => [verdict.claimId, verdict]));
    const counts: Record<string, number> = { 주장: claims.length, '근거 필요': needed.length, 판정함: 0, 아직: 0 };
    const items = needed.map((claim): CompareItem => {
      const verdict = latest.get(claim.claimId);
      const label = verdict ? VERDICTS[verdict.result].label : null;
      counts[label === null ? '아직' : '판정함']! += 1;
      if (label !== null) counts[label] = (counts[label] ?? 0) + 1;
      return { label: claim.text.slice(0, 80), refs: [{ kind: 'claim', id: claim.claimId }, ...(verdict ? [{ kind: 'verdict' as const, id: verdict.verdictId }] : [])], target: claim.target, ok: verdict !== undefined, note: label ?? '판정 없음' };
    });
    return { counts, items };
  },
});
