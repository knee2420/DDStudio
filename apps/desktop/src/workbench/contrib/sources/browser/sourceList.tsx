import { Badge } from 'design-kit/core/display/badge';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { useDragOver } from '../../../../base/browser/useDragOver';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../browser/icons';
import { OpenDocument } from '../../../services/editor/common/editorService';
import { AddOutsideSource, ISourcesService, KeepAsScrap, RemoveOutsideSource } from '../common/sources';
import { statusOf } from './sourceStatus';

/** 작업 폴더 밖에서 들인 자료. 끌어다 놓아도 들어온다. 원래 파일은 건드리지 않고 사본을 둔다 */
export function SourceList() {
  const sources = useService(ISourcesService);
  const commands = useService(ICommandService);
  const notifications = useService(INotificationService);
  const outside = useObservable(sources.outside);
  const over = useDragOver();
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <div
      className="app-source-list"
      data-over={over.isOver || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        over.enter();
      }}
      onDragLeave={over.leave}
      onDrop={(event) => {
        event.preventDefault();
        over.end();
        void sources.add([...event.dataTransfer.files]).catch((error: unknown) => notifications.error(error, '자료를 넣지 못했습니다'));
      }}
    >
      <Disclosure
        defaultOpen
        summary={<>폴더 밖 자료 {outside.length > 0 && <Badge variant="accent">{outside.length}</Badge>}</>}
        actions={<IconButton label="자료 들이기" onClick={() => commands.run(AddOutsideSource)}><Icon name="file-plus" /></IconButton>}
      >
        {outside.length === 0 && <p className="app-empty">PDF, 그림, 글 파일을 여기에 놓으세요</p>}
        <ul>
          {outside.map((source) => (
            <li key={source.sourceId}>
              <Pressable variant="row" title={source.title} onClick={() => commands.run(OpenDocument, { target: { uri: null, sourceId: source.sourceId, anchor: null } })}>
                <span>{source.title}</span>
                <small>{statusOf(source)}{source.markSets > 0 && ` · 마킹 ${source.markSets}벌`}</small>
              </Pressable>
              {removing === source.sourceId ? (
                <Button size="xs" variant="danger" onBlur={() => setRemoving(null)} onClick={() => { setRemoving(null); commands.run(RemoveOutsideSource, { sourceId: source.sourceId }); }}>정말 빼기</Button>
              ) : (
                <>
                  {source.fetchedAt !== null && <IconButton label="스크랩으로 남기기" onClick={() => commands.run(KeepAsScrap, { sourceId: source.sourceId })}><Icon name="save" /></IconButton>}
                  <IconButton label={`${source.title} 빼기`} title="목록에서 빼기" onClick={() => setRemoving(source.sourceId)}><Icon name="trash" /></IconButton>
                </>
              )}
            </li>
          ))}
        </ul>
      </Disclosure>
    </div>
  );
}
