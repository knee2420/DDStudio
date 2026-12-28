import type { Mark } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { locate } from '../../../../editor/common/anchors';
import { readBlocks } from '../../../../editor/common/documentText';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { ISourcesService, ViewSource } from '../../sources/common/sources';
import { getClaimActions } from '../common/claimActions';
import { badgeOf } from './evidenceBadge';
import { activeClaim, claimsOf, type ClaimRow } from './evidenceState';

/** 내 글의 주장마다 판정, 견준 것, 짚은 원문. 누르면 원문이 옆에 그 자리로 열린다 */
export function ClaimRail() {
  const active = useObservable(useService(IEditorService).active);
  const [uri, setUri] = useState(active?.uri ?? null);
  const rows = useObservable(claimsOf(useService(ISourcesService), uri));
  const ownRows = useObservable(claimsOf(useService(ISourcesService), active?.uri ?? null));
  // 근거를 누르면 원문이 앞에 온다. 그때도 보던 주장을 그대로 둔다
  useEffect(() => {
    if (active?.uri != null && (ownRows.length > 0 || rows.length === 0)) setUri(active.uri);
  }, [active, ownRows, rows]);
  const needed = rows.filter(({ claim }) => claim.needs);
  const rest = rows.filter(({ claim }) => !claim.needs);
  if (rows.length === 0) return <p className="app-empty">이 문서에는 근거를 맞대어 본 주장이 없습니다</p>;
  return (
    <div className="app-claims">
      {needed.map((row) => <ClaimItem key={row.claim.claimId} row={row} />)}
      {rest.length > 0 && (
        <details>
          <summary>근거가 필요 없는 것 {rest.length}</summary>
          {rest.map(({ claim }) => <p key={claim.claimId}>{claim.text} <small>{claim.why}</small></p>)}
        </details>
      )}
    </div>
  );
}

/** 나눌 때의 글이 지금도 그대로인지. 열지 않은 문서는 모른다 */
function useIsStale({ claim: { target, quote } }: ClaimRow): boolean {
  const texts = useService(ITextFileService);
  const model = texts.models.find((each) => each.uri === target.uri);
  const [, refresh] = useState(0);
  useEffect(() => {
    const subscription = model?.onDidChange(() => refresh((count) => count + 1));
    return () => subscription?.dispose();
  }, [model]);
  const { anchor } = target;
  if (!model || !anchor || quote === '') return false;
  if (anchor.kind !== 'node') return locate(model.uri, model.text, anchor) === null;
  const block = readBlocks(model.uri, model.text).find((each) => each.nodeId === anchor.nodeId);
  return !block?.text.includes(quote);
}

function ClaimItem({ row }: { row: ClaimRow }) {
  const { claim, verdict, marks } = row;
  const commands = useService(ICommandService);
  const isActive = useObservable(activeClaim) === claim.claimId;
  const isStale = useIsStale(row);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (isActive) box.current?.scrollIntoView({ block: 'nearest' });
  }, [isActive]);
  const { label, tone } = badgeOf(row);
  return (
    <article ref={box} aria-label={claim.text} data-active={isActive || undefined}>
      <button type="button" onClick={() => { activeClaim.set(claim.claimId); commands.run(OpenDocument, { target: claim.target }); }}>
        <b data-tone={tone}>{label}</b> {claim.text}
      </button>
      {isStale && <p className="app-notice">그 뒤에 글이 바뀌었습니다. 다시 확인해야 합니다</p>}
      {verdict && <p>{verdict.reason}</p>}
      {isActive && verdict && verdict.comparisons.length > 0 && (
        <table>
          <thead><tr><th>견준 것</th><th>내 글</th><th>원문</th></tr></thead>
          <tbody>
            {verdict.comparisons.map((comparison, index) => (
              <tr key={index} data-same={comparison.same}>
                <th>{comparison.same ? '=' : '≠'} {comparison.name}</th>
                <td>{comparison.claimSays}</td>
                <td>{comparison.sourceSays ?? '원문에 없음'}{comparison.how && <small> {comparison.how}</small>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {isActive && marks.map((mark) => <Quote key={mark.markId} mark={mark} />)}
      {isActive && getClaimActions().map((action) => <Button key={action.id} size="xs" variant="outline" onClick={() => commands.runById(action.id, action.input(claim))}>{action.label}</Button>)}
      {isActive && claim.falseIf && <small>이러면 틀린 말: {claim.falseIf}</small>}
    </article>
  );
}

function Quote({ mark }: { mark: Mark }) {
  const sources = useService(ISourcesService);
  const commands = useService(ICommandService);
  const title = useObservable(sources.stateOf({ uri: null, sourceId: mark.sourceId }))?.source;
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    if (mark.imageId) void sources.image(mark.imageId, 600).then((url) => !left && setImage(url), () => undefined);
    return () => void (left = true);
  }, [sources, mark.imageId]);
  const page = mark.anchor.kind === 'page' ? ` · ${mark.anchor.parts[0]!.page}쪽` : '';
  return (
    <button type="button" className="app-quote" title="원문에서 보기" onClick={() => commands.run(ViewSource, { target: { uri: title?.uri ?? null, sourceId: title?.uri ? null : mark.sourceId, snapshotId: null, anchor: mark.anchor, label: title?.title ?? '' } })}>
      {image ? <img src={image} alt={mark.quote} /> : mark.quote}
      <small>{title?.title ?? '자료'}{page}{mark.state !== 'placed' && ' · 원문이 바뀜'}</small>
    </button>
  );
}
