import './versions.css';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { CommitChanges, defaultLabel, IVersionsService } from '../common/versions';
import { ChangesTree } from './changesTree';
import { CommitList } from './commitList';

/** 변경 사항 : 마지막 커밋에서 바뀐 파일, 커밋, 지난 커밋 */
export function VersionsView() {
  const commands = useService(ICommandService);
  const service = useService(IVersionsService);
  const notifications = useService(INotificationService);
  const { changes, baseline, ready } = useObservable(service.status);
  const versions = useObservable(service.versions);
  const [label, setLabel] = useState('');
  const [isBusy, setBusy] = useState(false);
  const canCommit = !isBusy && (baseline === null || changes.length > 0);
  const commit = async () => {
    if (!canCommit) return;
    setBusy(true);
    try {
      await commands.execute(CommitChanges, { label });
      setLabel('');
    } catch (error) {
      // 적어 둔 말은 남긴다
      notifications.error(error, '커밋하지 못했습니다');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app-versions">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void commit();
        }}
      >
        <Textarea
          size="sm"
          aria-label="커밋 메시지"
          rows={2}
          placeholder={`${baseline === null ? '첫 커밋' : defaultLabel(changes)} (Ctrl+Enter로 커밋)`}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void commit();
          }}
        />
        <Button type="submit" variant="primary" size="sm" disabled={!canCommit}>{isBusy ? '커밋하는 중' : '커밋'}</Button>
      </form>
      <section className="app-changes" aria-label="변경 사항">
        <h3>변경 사항 {baseline !== null && <Badge variant="accent" className="app-count">{changes.length}</Badge>}</h3>
        {!ready && <p className="app-empty">폴더를 살피는 중</p>}
        {ready && baseline === null && <p className="app-empty">첫 커밋을 하면 그때부터 바뀐 파일이 여기에 모입니다</p>}
        {ready && baseline !== null && <div><ChangesTree changes={changes} baseline={baseline} /></div>}
      </section>
      {versions.length > 0 && (
        <section className="app-commit-list" aria-label="커밋">
          <h3>커밋</h3>
          <CommitList versions={versions} />
        </section>
      )}
    </div>
  );
}
