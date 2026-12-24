import { Claim, ExcerptCard, Verdict, type ClaimId, type SourceId, type TaskId, type Uri } from 'contracts';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ISourceHostService } from '../../sources/common/sourceHost';
import { IEvidenceHostService } from '../common/evidence';

class EvidenceHostService implements IEvidenceHostService {
  private readonly claimStore;
  private readonly verdictStore;
  private readonly cardStore;
  private readonly failures = new Map<ClaimId, number>();

  constructor(
    database: IDatabase,
    workspaces: IWorkspaceHostService,
    private readonly sources: ISourceHostService,
  ) {
    const { claims, verdicts, cards } = database.records;
    this.claimStore = new RecordStore(claims, Claim, workspaces, (claim) => ({ id: claim.claimId, keys: { task_id: claim.taskId, uri: claim.target.uri } }));
    this.verdictStore = new RecordStore(verdicts, Verdict, workspaces, (verdict) => ({ id: verdict.verdictId, keys: { claim_id: verdict.claimId } }));
    this.cardStore = new RecordStore(cards, ExcerptCard, workspaces, (card) => ({ id: card.cardId, keys: { source_id: card.sourceId } }));
  }

  claims({ uri, taskId }: { uri?: Uri; taskId?: TaskId }): Promise<Claim[]> {
    return this.claimStore.list({ keys: { ...(uri !== undefined && { uri }), ...(taskId !== undefined && { task_id: taskId }) } });
  }
  getClaims(ids: readonly ClaimId[]): Promise<Claim[]> {
    return this.claimStore.getMany(ids);
  }
  async putClaims(claims: readonly Claim[]): Promise<void> {
    if (claims.length === 0) return;
    await this.claimStore.put(...claims);
    const uris = [...new Set(claims.flatMap((claim) => claim.target.uri ?? []))];
    this.sources.notify('links', [...claims.map((claim) => ({ kind: 'claim' as const, id: claim.claimId })), ...uris.map((id) => ({ kind: 'document' as const, id }))]);
  }
  /** 주장마다 마지막에 받은 것이 뒤에 온다 */
  async verdictsOf(claimIds: readonly ClaimId[]): Promise<Verdict[]> {
    return (await Promise.all(claimIds.map((id) => this.verdictStore.list({ keys: { claim_id: id } })))).flat();
  }
  async putVerdict(verdict: Verdict): Promise<void> {
    await this.verdictStore.put(verdict);
    this.failures.delete(verdict.claimId);
    const [claim] = await this.getClaims([verdict.claimId]);
    this.sources.notify('links', [{ kind: 'verdict', id: verdict.verdictId }, { kind: 'claim', id: verdict.claimId }, ...(claim?.target.uri ? [{ kind: 'document' as const, id: claim.target.uri }] : [])]);
  }
  cardsOf(sourceId: SourceId): Promise<ExcerptCard[]> {
    return this.cardStore.list({ keys: { source_id: sourceId } });
  }
  getCards(ids: readonly string[]): Promise<ExcerptCard[]> {
    return this.cardStore.getMany(ids);
  }
  async putCards(cards: readonly ExcerptCard[]): Promise<void> {
    if (cards.length === 0) return;
    await this.cardStore.put(...cards);
    this.sources.notify('links', cards.flatMap((card) => [{ kind: 'card' as const, id: card.cardId }, { kind: 'source' as const, id: card.sourceId }]));
  }
  countFailure(claimId: ClaimId): number {
    const count = (this.failures.get(claimId) ?? 0) + 1;
    this.failures.set(claimId, count);
    return count;
  }
}
registerSingleton(IEvidenceHostService, EvidenceHostService, [IDatabase, IWorkspaceHostService, ISourceHostService]);
