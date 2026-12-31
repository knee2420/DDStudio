import type { Hunk, Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { useObservable } from '../../../../base/browser/useObservable';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { IPendingFilesService, urisOf, type PendingFileItem } from '../../pendingFiles/common/pendingFiles';
import { IncludeSkipped, IReviewService, KeepEdits, RevertEdits, type DocumentReview } from '../common/review';
import { groupsOf } from './changeBar';

const PENDING_KIND_LABELS: Readonly<Record<PendingFileItem['kind'], string>> = {
  saveImage: '새 그림',
  writeFile: '새 파일',
  writeBundle: '새 파일 묶음',
  trash: '휴지통으로 보내기',
};

/** 전후 목록. 묶음마다 접힌다. 열지 않은 문서와 파일 변경도 보인다 */
export function ChangeList() {
  const reviews = useService(IReviewService);
  const pendingFiles = useService(IPendingFilesService);
  const commands = useService(ICommandService);
  const counts = useObservable(reviews.counts);
  const pending = useObservable(pendingFiles.items);
  const activeUri = useObservable(useService(IEditorService).active)?.uri ?? null;
  const review = useObservable(reviews.reviewOf(activeUri ?? ''));
  const others = [...counts].filter(([uri]) => uri !== review?.uri);
  if (!review && others.length === 0 && pending.length === 0) return <p className="app-empty">승인을 기다리는 것이 없습니다</p>;
  return (
    <div className="app-change-list">
      {review && <Changes review={review} />}
      {others.length > 0 && (
        <section aria-label="다른 문서">
          <h3>다른 문서</h3>
          {others.map(([uri, count]) => (
            <button key={uri} type="button" className="app-change-file" title={uri} onClick={() => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor: null } })}>
              {baseName(uri)} <b>{count}</b>
            </button>
          ))}
          <Button size="sm" variant="outline" onClick={() => commands.run(KeepEdits)}>모든 문서 승인</Button>
        </section>
      )}
      {pending.length > 0 && (
        <section aria-label="파일 및 그림 변경">
          <h3>파일 · 그림 변경</h3>
          {pending.map((item) => (
            <div key={item.id} className="app-change">
              <div className="app-change-files">
                <small>{PENDING_KIND_LABELS[item.kind]}{urisOf(item).length > 1 && ` · ${urisOf(item).length}개`}</small>
                <ul>{urisOf(item).map((uri) => <li key={uri}>{uri}</li>)}</ul>
              </div>
              <span>
                <button type="button" data-tone="success" aria-label={`파일 변경 승인 · ${baseName(item.uri)}`} onClick={() => void pendingFiles.approve(item.id)}>✓</button>
                <button type="button" data-tone="danger" aria-label={`파일 변경 거절 · ${baseName(item.uri)}`} onClick={() => void pendingFiles.reject(item.id)}>✕</button>
              </span>
            </div>
          ))}
          <div className="app-change-all">
            <Button size="sm" variant="outline" onClick={() => void pendingFiles.reject(null)}>파일 모두 거절</Button>
            <Button size="sm" variant="primary" onClick={() => void pendingFiles.approve(null)}>파일 모두 승인</Button>
          </div>
        </section>
      )}
    </div>
  );
}

function Changes({ review: { uri, hunks, skipped } }: { review: DocumentReview }) {
  const commands = useService(ICommandService);
  return (
    <section aria-label={baseName(uri)}>
      <h3>{baseName(uri)}</h3>
      {[...groupsOf(hunks)].map(([group, own]) => {
        const hunkIds = own.map((hunk) => hunk.hunkId);
        return (
          <details key={group} open>
            <summary>
              {group} <b>{own.length}</b>
              <span className="app-spacer" />
              <Button size="sm" variant="ghost" onClick={(event) => { event.preventDefault(); commands.run(RevertEdits, { uri, hunkIds }); }}>거절</Button>
              <Button size="sm" variant="ghost" onClick={(event) => { event.preventDefault(); commands.run(KeepEdits, { uri, hunkIds }); }}>승인</Button>
            </summary>
            {own.map((hunk) => <Change key={hunk.hunkId} uri={uri} hunk={hunk} />)}
          </details>
        );
      })}
      {skipped.length > 0 && (
        <details>
          <summary>건너뜀 <b>{skipped.length}</b></summary>
          {skipped.map((hit) => (
            <div key={hit.hitId} className="app-change">
              <button type="button" onClick={() => commands.run(OpenDocument, { target: hit.target })}>{hit.before}<mark>{hit.text}</mark>{hit.after}</button>
              <Button size="sm" variant="ghost" onClick={() => commands.run(IncludeSkipped, { uri, hitIds: [hit.hitId] })}>이것도 고치기</Button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

function Change({ uri, hunk }: { uri: Uri; hunk: Hunk }) {
  const reviews = useService(IReviewService);
  const commands = useService(ICommandService);
  const active = useObservable(reviews.active);
  const open = () => {
    reviews.setActive({ uri, hunkId: hunk.hunkId });
    commands.run(OpenDocument, { target: hunk.target });
  };
  const choice = { uri, hunkIds: [hunk.hunkId] };
  return (
    <div className="app-change" data-active={active?.hunkId === hunk.hunkId || undefined}>
      <button type="button" onClick={open}>
        {hunk.before !== '' && <del>{hunk.before}</del>}
        {hunk.after !== '' && <ins>{hunk.after}</ins>}
        {hunk.before === '' && hunk.after === '' && <div>{hunk.target.label}</div>}
        {hunk.reason !== '' && <small>{hunk.reason}</small>}
      </button>
      <span>
        <button type="button" data-tone="success" aria-label="승인" onClick={() => commands.run(KeepEdits, choice)}>✓</button>
        <button type="button" data-tone="danger" aria-label="거절" onClick={() => commands.run(RevertEdits, choice)}>✕</button>
      </span>
    </div>
  );
}
