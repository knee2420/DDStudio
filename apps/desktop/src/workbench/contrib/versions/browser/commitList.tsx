import { IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { changeMarks } from 'version-control/react';
import { useMemo, useState } from 'react';
import { baseName, parentOf } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../browser/icons';
import { CompareVersion, RestoreVersionCommand, type VersionInfo } from '../common/versions';
import { toPackageChange } from './changesTree';

const timeOf = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 지난 커밋. 한 줄에 하나이고, 펴면 그 커밋이 바꾼 파일이 나온다. 가장 최근 것이 위다 */
export function CommitList({ versions }: { versions: readonly VersionInfo[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <ol className="app-commits">
      {versions.toReversed().map((version) => <Commit key={version.id} version={version} isOpen={open.has(version.id)} onToggle={() => toggle(version.id)} />)}
    </ol>
  );
}

function Commit({ version: { id, label, createdAt, files, parentId, changeCount, changes }, isOpen, onToggle }: { version: VersionInfo; isOpen: boolean; onToggle: () => void }) {
  const commands = useService(ICommandService);
  const marks = useMemo(() => (isOpen ? changeMarks(changes.map(toPackageChange)) : null), [isOpen, changes]);
  return (
    <li>
      <div className="app-commit">
        <Pressable variant="row" aria-expanded={isOpen} title={`${label}\n${new Date(createdAt).toLocaleString('ko-KR')}`} onClick={onToggle}>
          <Icon name={isOpen ? 'chevron-down' : 'chevron-right'} size={12} />
          <span>{label}</span>
          <time>{timeOf(createdAt)}</time>
        </Pressable>
        <span className="app-change-actions">
          <IconButton label="지금과 견주기" onClick={() => commands.run(CompareVersion, { from: id })}><Icon name="history" size={13} /></IconButton>
          <IconButton label="이 커밋으로 되돌리기" title="작업 폴더를 이 커밋으로 되돌리기" onClick={() => commands.run(RestoreVersionCommand, { id })}><Icon name="undo" size={13} /></IconButton>
        </span>
      </div>
      {marks && (
        <ul aria-label={`${label}에서 바뀐 파일`}>
          {parentId === null && <li className="app-commit-note">첫 커밋 · 파일 {files}개</li>}
          {parentId !== null && changes.map((change) => {
            const mark = marks.get(change.uri)!;
            return (
              <li key={change.uri}>
                <Pressable variant="row" title={`${change.uri} · ${mark.label}`} onClick={() => commands.run(CompareVersion, { from: parentId, to: id, uri: change.uri, oldUri: change.oldUri })}>
                  <span>{baseName(change.uri)}</span>
                  <small>{parentOf(change.uri)}</small>
                  <b data-tone={mark.tone}>{mark.letter}</b>
                </Pressable>
              </li>
            );
          })}
          {parentId !== null && changeCount > changes.length && (
            <li><Pressable variant="row" onClick={() => commands.run(CompareVersion, { from: parentId, to: id })}>외 {changeCount - changes.length}개 모두 보기</Pressable></li>
          )}
        </ul>
      )}
    </li>
  );
}
