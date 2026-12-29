import { Disposable } from '../../../../base/common/lifecycle';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { serveRecords } from '../../../../platform/storage/node/serveRecords';
import { ICitationHostService } from './citationHost';
import { CitationRecords, SearchScholar } from '../common/citations';
import './citationHostService';
import './citationTools';

class CitationsHost extends Disposable {
  constructor(channel: IWindowChannel, citations: ICitationHostService, entitlements: IEntitlementHostService) {
    super();
    this.register(serveRecords(channel, CitationRecords, citations.store, { idOf: ({ citationId }) => citationId, require: () => entitlements.require('citations'), written: ({ updatedAt: _, ...written }) => written }));
    this.register(
      channel.handle(SearchScholar, (query, { signal }) => {
        entitlements.require('citations');
        return citations.search(query, signal);
      }),
    );
  }
}
hostContributions.register('citations', CitationsHost, [IWindowChannel, ICitationHostService, IEntitlementHostService]);
