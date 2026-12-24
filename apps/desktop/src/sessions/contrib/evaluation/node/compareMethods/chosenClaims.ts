import type { Claim, Ref } from 'contracts';
import type { ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import type { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation';
import { IEvidenceHostService } from '../../../../../workbench/contrib/evidence/common/evidence';

/** 비우면 이번 일에서 나눈 주장. 문서를 주면 그 문서의 이번 일 것 */
export async function chosenClaims(accessor: ServicesAccessor, refs: readonly Ref[], call: ToolCall): Promise<Claim[]> {
  const evidence = accessor.get(IEvidenceHostService);
  const claims = new Map((await evidence.getClaims(refs.filter((ref) => ref.kind === 'claim').map((ref) => ref.id))).map((claim) => [claim.claimId, claim]));
  const documents = new Set(refs.filter((ref) => ref.kind === 'document').map((ref) => ref.id));
  if (refs.length === 0 || documents.size > 0) for (const claim of await evidence.claims({ taskId: call.taskId })) if (refs.length === 0 || documents.has(claim.target.uri ?? '')) claims.set(claim.claimId, claim);
  return [...claims.values()];
}
