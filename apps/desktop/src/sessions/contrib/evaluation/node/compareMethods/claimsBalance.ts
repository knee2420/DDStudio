import type { CompareItem } from 'contracts';
import { z } from 'zod';
import { IDatabase } from '../../../../../platform/storage/common/storage';
import { registerCompareMethod } from '../../common/compareMethod';
import { chosenClaims } from './chosenClaims';

const Search = z.object({ side: z.enum(['for', 'against']).nullable(), queries: z.array(z.string()) });

registerCompareMethod({
  id: 'claims.balance',
  title: '반대쪽도 찾았는지 세기',
  needs: ['주장'],
  counts: ['양쪽 찾음', '한쪽만', '안 찾음'],
  show: 'table',
  refs: { kinds: ['document', 'claim'], optional: true },
  options: {},
  async run(accessor, { refs }, call) {
    const { searches } = accessor.get(IDatabase).records;
    const counts = { '양쪽 찾음': 0, 한쪽만: 0, '안 찾음': 0 };
    const items: CompareItem[] = [];
    for (const claim of (await chosenClaims(accessor, refs, call)).filter((each) => each.needs)) {
      const found = (await searches.list({ keys: { claim_id: claim.claimId } })).flatMap((body) => Search.safeParse(body).data ?? []);
      const sides = new Set(found.flatMap(({ side }) => side ?? []));
      const name = sides.size === 2 ? '양쪽 찾음' : sides.size === 1 ? '한쪽만' : '안 찾음';
      counts[name] += 1;
      items.push({ label: claim.text.slice(0, 80), refs: [{ kind: 'claim', id: claim.claimId }], target: claim.target, ok: sides.size === 2, note: sides.size === 1 ? (sides.has('for') ? '맞다는 쪽만 찾음' : '틀리다는 쪽만 찾음') : name });
    }
    return { counts, items };
  },
});
