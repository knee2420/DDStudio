import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { registerWebAction } from '../../../../workbench/common/webActions';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { ShowChat } from '../../chat/common/chat';
import { IComposerContext } from '../../chat/common/chatService';

registerWebAction({
  id: 'region', order: 2,
  component: function AttachRegion({ page: { url, title, pick, cancelPick } }) {
    const context = useService(IComposerContext);
    const commands = useService(ICommandService);
    const sources = useService(ISourcesService);
    const notifications = useService(INotificationService);
    const entitlements = useService(IEntitlementService);
    useObservable(entitlements.state);
    const [isPicking, setIsPicking] = useState(false);
    const start = async () => {
      if (!entitlements.has('webAnalysis')) return entitlements.explain('webAnalysis');
      setIsPicking(true);
      try {
        const region = await pick();
        if (!region) return;
        for (const { sourceId, title: name } of await sources.addWebRegion({ url, title, ...region })) context.add({ kind: 'source', role: 'material', target: { uri: null, sourceId, snapshotId: null, anchor: null, label: name } });
        commands.run(ShowChat);
      } catch (error) {
        notifications.error(error, '짚은 자리를 붙이지 못했습니다');
      } finally {
        setIsPicking(false);
      }
    };
    const label = isPicking ? '자리 짚기 그만두기' : '자리를 짚어 대화에 붙이기';
    return <Button size="icon" variant="ghost" aria-label={label} title={label} aria-pressed={isPicking} onClick={() => (isPicking ? cancelPick() : void start())}><Icon name="crop" size={14} /></Button>;
  },
});
