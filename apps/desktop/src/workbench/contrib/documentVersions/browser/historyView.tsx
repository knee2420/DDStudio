import './documentVersions.css';
import type { Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { onUnexpectedError } from '../../../../base/common/event';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { IEditorService } from '../../../services/editor/common/editorService';
import { COMPARE_PANEL } from '../../versions/common/versions';
import { CompareDocumentVersion, IDocumentVersionsService, RestoreDocumentVersion, SaveDocument, type DocumentVersionInfo } from '../common/documentVersions';

const timeOf = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 이력 : 지금 문서 하나의 버전. 작업 폴더의 커밋과는 따로다 */
export function HistoryView() {
  const service = useService(IDocumentVersionsService);
  const active = useObservable(useService(IEditorService).active);
  const tab = useObservable(useService(ILayoutService).activeTab);
  // 견주는 동안에도 그 문서의 이력을 보인다. 다른 버전을 이어서 고를 수 있다
  const compared = tab?.type === COMPARE_PANEL ? tab.params['document'] : null;
  const uri = typeof compared === 'string' ? compared : (active?.uri ?? null);
  const [history, setHistory] = useState<{ uri: Uri; versions: readonly DocumentVersionInfo[] } | null>(null);
  useEffect(() => {
    if (uri === null) return;
    let run = 0;
    const load = () => {
      const mine = (run += 1);
      service.list(uri).then((versions) => mine === run && setHistory({ uri, versions }), onUnexpectedError);
    };
    load();
    const watching = service.onDidChange((changed) => (changed === null || changed === uri) && load());
    return () => {
      run = -1;
      watching.dispose();
    };
  }, [service, uri]);
  if (uri === null) return <p className="app-empty">문서를 열면 그 문서의 지난 모습이 나옵니다</p>;
  if (history?.uri !== uri) return null;
  return <History key={uri} uri={uri} versions={history.versions} />;
}

function History({ uri, versions }: { uri: Uri; versions: readonly DocumentVersionInfo[] }) {
  const commands = useService(ICommandService);
  const [label, setLabel] = useState('');
  return (
    <div className="app-history">
      <h3 title={uri}>{baseName(uri)}</h3>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          commands.run(SaveDocument, { label, uri });
          setLabel('');
        }}
      >
        <Input aria-label="버전의 이름" placeholder={`버전 ${versions.length + 1}`} value={label} onChange={(event) => setLabel(event.target.value)} />
        <Button type="submit" variant="primary" size="sm" title="지금 글을 버전으로 남기기 (Ctrl+S)">저장</Button>
      </form>
      {versions.length === 0 && <p className="app-empty">아직 남긴 버전이 없습니다. Ctrl+S로 지금 글을 남깁니다</p>}
      <ol aria-label="문서의 이력">
        {versions.toReversed().map((version, index, all) => <VersionRow key={version.id} uri={uri} version={version} previous={all[index + 1] ?? null} />)}
      </ol>
    </div>
  );
}

function VersionRow({ uri, version, previous }: { uri: Uri; version: DocumentVersionInfo; previous: DocumentVersionInfo | null }) {
  const commands = useService(ICommandService);
  const service = useService(IDocumentVersionsService);
  const notifications = useService(INotificationService);
  const [naming, setNaming] = useState<string | null>(null);
  const rename = () => {
    const label = naming?.trim();
    setNaming(null);
    if (label && label !== version.label) service.rename(uri, version.id, label).catch((error: unknown) => notifications.error(error));
  };
  return (
    <li>
      {naming !== null ? (
        <Input
          aria-label="버전의 새 이름"
          autoFocus
          value={naming}
          onChange={(event) => setNaming(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') rename();
            if (event.key === 'Escape') setNaming(null);
          }}
        />
      ) : (
        <button type="button" className="app-history-open" title="지금 글과 견주기" onClick={() => commands.run(CompareDocumentVersion, { uri, from: version.id })}>
          <span>{version.label}</span>
          <time>{timeOf(version.createdAt)}</time>
        </button>
      )}
      <span className="app-history-actions">
        {previous && <Button variant="ghost" size="icon" aria-label="앞 버전과 견주기" title="앞 버전과 견주기" onClick={() => commands.run(CompareDocumentVersion, { uri, from: previous.id, to: version.id })}><Icon name="history" size={13} /></Button>}
        <Button variant="ghost" size="icon" aria-label="이름 바꾸기" title="이름 바꾸기" onClick={() => setNaming(version.label)}><Icon name="pencil" size={13} /></Button>
        <Button variant="ghost" size="icon" aria-label="이 버전으로 되돌리기" title="이 버전으로 되돌리기" onClick={() => commands.run(RestoreDocumentVersion, { uri, id: version.id })}><Icon name="undo" size={13} /></Button>
      </span>
    </li>
  );
}
