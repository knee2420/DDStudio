import './versions.css';
import type { Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import type { Checkpoint } from 'version-control';
import { changeMarks, CheckpointTimeline } from 'version-control/react';
import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { onUnexpectedError } from '../../../../base/common/event';
import { baseName, parentOf } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IEditorService } from '../../../services/editor/common/editorService';
import { CompareVersion, defaultLabel, IVersionsService, RestoreVersionCommand, SaveVersion, type VersionChange, type VersionInfo } from '../common/versions';

/** 목록 화면은 패키지의 것을 쓴다. 파일 목록은 넘겨받지 않으므로 개수만 맞춘다 */
const toCheckpoint = ({ id, label, author, createdAt, files }: VersionInfo): Checkpoint => ({
  id,
  label,
  authorType: author === 'agent' ? 'agent' : 'human',
  createdAt,
  annotations: [],
  files: Object.fromEntries(Array.from({ length: files }, (_, index) => [String(index), { path: '', kind: 'text', hash: '', size: 0 }])),
});
function Timeline({ versions, uri }: { versions: readonly VersionInfo[]; uri: Uri | null }) {
  const commands = useService(ICommandService);
  const checkpoints = useMemo(() => versions.map(toCheckpoint), [versions]);
  return <CheckpointTimeline checkpoints={checkpoints} onCompare={(from) => commands.run(CompareVersion, { from, uri })} onRestore={(id) => commands.run(RestoreVersionCommand, { id, uris: uri === null ? null : [uri] })} />;
}

export const toPackageChange = ({ uri, oldUri, ...change }: VersionChange) => ({ ...change, path: uri, ...(oldUri !== null && { oldPath: oldUri }) });

/** 버전 : 마지막 버전에서 바뀐 것, 저장, 지난 버전 */
export function VersionsView() {
  const commands = useService(ICommandService);
  const service = useService(IVersionsService);
  const { changes, baseline, ready } = useObservable(service.status);
  const versions = useObservable(service.versions);
  const [label, setLabel] = useState('');
  const marks = useMemo(() => changeMarks(changes.map(toPackageChange)), [changes]);
  const canSave = baseline === null || changes.length > 0;
  return (
    <div className="app-versions">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          commands.run(SaveVersion, { label });
          setLabel('');
        }}
      >
        <Input aria-label="버전의 이름" placeholder={baseline === null ? '첫 버전' : defaultLabel(changes)} value={label} onChange={(event) => setLabel(event.target.value)} />
        <Button type="submit" variant="primary" size="sm" disabled={!canSave}>저장</Button>
      </form>
      <section aria-label="바뀐 파일">
        <h3>{baseline === null ? '아직 저장한 버전이 없습니다' : `마지막 버전에서 바뀐 것 ${changes.length}`}</h3>
        {!ready && <p className="app-empty">폴더를 살피는 중</p>}
        <ul>
          {changes.map((change) => {
            const mark = marks.get(change.uri)!;
            return (
              <li key={change.uri}>
                <button type="button" title={`${change.uri} · ${mark.label}`} onClick={() => commands.run(CompareVersion, { from: baseline!, uri: change.oldUri === null ? change.uri : null })}>
                  <span>{baseName(change.uri)}</span>
                  <small>{parentOf(change.uri)}</small>
                  <b data-tone={mark.tone}>{mark.letter}</b>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="지난 버전">
        <h3>지난 버전</h3>
        <Timeline versions={versions} uri={null} />
      </section>
    </div>
  );
}

/** 지금 문서가 달라진 버전만 */
export function HistoryView() {
  const service = useService(IVersionsService);
  const active = useObservable(useService(IEditorService).active);
  const versions = useObservable(service.versions);
  const uri = active?.uri ?? null;
  const [history, setHistory] = useState<{ uri: Uri; versions: readonly VersionInfo[] } | null>(null);
  useEffect(() => {
    if (uri === null) return;
    let left = false;
    service.history(uri).then((found) => !left && setHistory({ uri, versions: found }), onUnexpectedError);
    return () => void (left = true);
  }, [service, uri, versions]);
  if (uri === null) return <p className="app-empty">문서를 열면 그 문서의 지난 모습이 나옵니다</p>;
  if (history?.uri !== uri) return null;
  return (
    <div className="app-versions">
      <section aria-label="문서의 이력">
        <h3>{baseName(uri)}</h3>
        <Timeline versions={history.versions} uri={uri} />
      </section>
    </div>
  );
}
