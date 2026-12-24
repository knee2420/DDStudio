import { Button } from 'design-kit/core/inputs/button';
import { MergeView } from 'version-control/react';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ITextFileService, type ITextFileModel } from '../../../services/textfile/common/textfiles';

/** 바깥에서 같은 곳을 고쳤을 때. 두 글을 나란히 보이고 고르게 한다 */
export function ConflictLayer({ model }: DocumentLayerProps) {
  const file = useService(ITextFileService).get(model.uri);
  return file ? <Conflict model={file} /> : null;
}

function Conflict({ model }: { model: ITextFileModel }) {
  const texts = useService(ITextFileService);
  const notifications = useService(INotificationService);
  const status = useObservable(model.status);
  const [text, setText] = useState<string | null>(null);
  if (status.kind !== 'conflict') return null;
  const run = (work: Promise<void>) => void work.catch((error: unknown) => notifications.error(error));
  return (
    <section className="app-conflict" aria-label="겹친 곳 고르기">
      <p className="app-notice" role="alert">다른 곳에서도 이 문서의 같은 자리를 고쳤습니다. 어느 글을 남길지 고르면 저장합니다.</p>
      <MergeView merge={status.merge} labels={{ local: '이 창에서 쓴 글', external: '파일에 있는 글' }} onChange={setText} />
      <footer>
        <Button variant="ghost" size="sm" onClick={() => run(texts.discard(model.uri))}>파일에 있는 글로 모두 바꾸기</Button>
        <Button variant="primary" size="sm" disabled={text === null} onClick={() => run(texts.resolveConflict(model.uri, text!))}>이대로 저장</Button>
      </footer>
    </section>
  );
}
