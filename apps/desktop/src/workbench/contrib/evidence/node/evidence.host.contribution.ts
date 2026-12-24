import type { Claim, Verdict } from 'contracts';
import { Disposable } from '../../../../base/common/lifecycle';
import { formatOf } from '../../../../platform/documentReader/common/documentReader';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { IMarkHostService } from '../../marks/common/markHost';
import { ISourceHostService } from '../../sources/common/sourceHost';
import { LoadSource } from '../../sources/common/sources';
import { IEvidenceHostService } from '../common/evidence';
import './evidenceService';
import './evidenceTools';

/** 문서나 자료 하나에 딸린 것을 한 번에 준다 */
class EvidenceHost extends Disposable {
  constructor(channel: IWindowChannel, sources: ISourceHostService, marks: IMarkHostService, evidence: IEvidenceHostService) {
    super();
    this.register(
      channel.handle(LoadSource, async ({ target }) => {
        // 내 문서도 자료로 쓰일 수 있다. 둘 다 준다
        const claims: Claim[] = target.uri === null ? [] : await evidence.claims({ uri: target.uri });
        const verdicts: Verdict[] = await evidence.verdictsOf(claims.map((claim) => claim.claimId));
        const format = target.uri === null ? null : formatOf(target.uri);
        const record = target.sourceId !== null || (format !== null && format !== 'text') ? await sources.resolve(target) : target.uri === null ? null : await sources.find(target.uri);
        const own = record ? await marks.marksOf({ sourceId: record.info.sourceId }) : [];
        // 주장이 가리키는 다른 자료의 마킹도 함께 준다. 누르면 그 자리를 연다
        const elsewhere = await marks.getMarks([...new Set(verdicts.flatMap((verdict) => verdict.markIds))].filter((id) => !own.some((mark) => mark.markId === id)));
        const all = [...own, ...elsewhere];
        return {
          source: record && (await sources.toInfos([record]))[0]!,
          card: record?.card ?? null,
          sets: record ? await marks.sets([record.info.sourceId]) : [],
          marks: all,
          links: await marks.linksOf([...all.map((mark) => mark.markId), ...claims.map((claim) => claim.claimId)]),
          cards: record ? await evidence.cardsOf(record.info.sourceId) : [],
          claims,
          verdicts,
        };
      }),
    );
  }
}
hostContributions.register('evidence', EvidenceHost, [IWindowChannel, ISourceHostService, IMarkHostService, IEvidenceHostService]);
