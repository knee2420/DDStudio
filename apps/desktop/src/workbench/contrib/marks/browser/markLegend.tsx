import type { MarkSet } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Menu } from 'design-kit/core/overlays/menu';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { SourceKey } from '../../sources/common/sources';
import { AddMark, MY_LABELS, MY_REQUEST, RemoveMark, SwitchMarkSets } from '../common/marks';
import { IMarksService } from './marksService';

/** 색마다의 뜻과, 어느 요청의 마킹을 볼지. 이름표는 요청마다 다르므로 벌을 바꾸면 색 설명도 바뀐다 */
export function MarkLegend({ target, compact = false }: { target: SourceKey; compact?: boolean }) {
  const service = useService(IMarksService);
  const commands = useService(ICommandService);
  const { state, setIds } = useObservable(service.shown(target));
  const active = useObservable(service.active);
  const sets = state?.sets ?? [];
  const shown = sets.filter((set) => setIds.includes(set.markSetId));
  if (compact && sets.length === 0) return null;
  const sourceId = state?.source?.sourceId ?? null;
  const own = state?.marks.filter((mark) => mark.sourceId === sourceId) ?? [];
  const picked = own.find((mark) => mark.markId === active);
  const isMine = picked && sets.some((set) => set.markSetId === picked.markSetId && set.request === MY_REQUEST);
  const nameOf = (set: MarkSet) => `${set.request} (${own.filter((mark) => mark.markSetId === set.markSetId).length})`;
  const switchTo = (markSetIds: string[]) => sourceId && commands.run(SwitchMarkSets, { sourceId, markSetIds });
  return (
    <div className="app-mark-legend" role="toolbar" aria-label="마킹">
      {sets.length > 0 && (
        <Menu.Root>
          <Menu.Trigger render={<Button variant="outline" size="xs" title="어느 요청의 마킹을 볼지" />}>{shown.length === 0 ? '마킹 숨김' : shown.map(nameOf).join(' + ')}</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="start">
              <Menu.Popup>
                {sets.map((set) => <Menu.Item key={set.markSetId} onClick={() => switchTo([set.markSetId])}>{setIds.includes(set.markSetId) ? '✓ ' : ''}{nameOf(set)}</Menu.Item>)}
                <Menu.Separator />
                {sets.length > 1 && <Menu.Item onClick={() => switchTo(sets.map((set) => set.markSetId))}>모두 겹쳐 보기</Menu.Item>}
                <Menu.Item onClick={() => switchTo([])}>모두 숨기기</Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {shown.flatMap((set) =>
        set.labels.map((label) => {
          const count = own.filter((mark) => mark.markSetId === set.markSetId && mark.labelId === label.id).length;
          return count > 0 && <span key={`${set.markSetId}/${label.id}`} className="app-mark-label" title={label.meaning}><i className="app-mark" data-tone={label.tone} data-shape={label.shape} />{label.name} {count}</span>;
        }),
      )}
      {state?.source && shown.some((set) => set.request !== MY_REQUEST) && state.source.pages > 1 && <span className="app-mark-read">{Math.max(...shown.map((set) => set.readPages[sourceId!]?.length ?? 0))}/{state.source.pages}쪽 봄</span>}
      <span className="app-spacer" />
      {picked && <span className="app-mark-picked">{picked.reason || picked.quote.slice(0, 60)}</span>}
      {isMine && <Button size="xs" variant="ghost" onClick={() => commands.run(RemoveMark, { markId: picked.markId })}>마킹 지우기</Button>}
      {!compact && MY_LABELS.map((label) => (
        // 누르는 동안 고른 글이 풀리지 않게 한다
        <Button key={label.id} size="xs" variant="ghost" title={`고른 글에 표시 · ${label.meaning}`} onMouseDown={(event) => event.preventDefault()} onClick={() => commands.run(AddMark, { labelId: label.id })}>
          <i className="app-mark" data-tone={label.tone} data-shape={label.shape} />{label.name}
        </Button>
      ))}
    </div>
  );
}
