import './reader.css';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { ISourcesService } from '../../../../workbench/contrib/sources/common/sources';
import { registerWebAction } from '../../../../workbench/common/webActions';
import { registerView } from '../../../../workbench/common/views';
import { ISourceViewModels } from '../../../../workbench/services/editor/browser/sourceViewModel';
import { ShowChat } from '../../chat/common/chat';
import { IComposerContext } from '../../chat/common/chatService';
import { READER_VIEW, SummarizeSource } from '../common/reader';
import { ReaderBar } from './readerBar';
import './readerService';
import { ReaderView } from './readerView';

registerView({ id: READER_VIEW, title: '요약', icon: 'sparkles', location: 'right', order: 4, component: ReaderView });
windowContributions.register('readerBar', class { constructor(views: ISourceViewModels) { views.addToolbar(ReaderBar); } }, [ISourceViewModels]);
registerAction(SummarizeSource, { title: '자료 요약', icon: 'sparkles', feature: 'reader', when: 'tabOpen' }, (accessor) => accessor.get(ILayoutService).showView(READER_VIEW));

registerWebAction({
  id: 'chat', order: 1,
  component: function AttachPage({ page: { url, title, html } }) {
    const context = useService(IComposerContext);
    const commands = useService(ICommandService);
    const sources = useService(ISourcesService);
    const notifications = useService(INotificationService);
    const [isAdding, setIsAdding] = useState(false);
    // 주소만 주지 않고 사본으로 고정한다. 에이전트가 읽고, 근거로 짚고, 나중에도 그 글이 남는다
    const attach = async () => {
      setIsAdding(true);
      try {
        const added = await sources.addPage({ url, html: await html() });
        context.add({ kind: 'source', role: 'material', target: { uri: null, sourceId: added.sourceId, snapshotId: null, anchor: null, label: added.title || title } });
        commands.run(ShowChat);
      } catch (error) {
        notifications.error(error, '페이지를 붙이지 못했습니다');
      } finally {
        setIsAdding(false);
      }
    };
    return <Button size="icon" variant="ghost" aria-label="이 페이지를 대화에 붙이기" title="이 페이지를 대화에 붙이기" disabled={isAdding} onClick={() => void attach()}><Icon name="chat-new" size={14} /></Button>;
  },
});
