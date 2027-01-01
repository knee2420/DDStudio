import { Pressable } from 'design-kit/core/inputs/pressable';
import './review.css';
import type { Hunk } from 'contracts';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { useObservable } from '../../../../base/browser/useObservable';
import type { DocumentLayerProps } from '../../../../editor/browser/documentLayers';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { GoToNextEdit, GoToPreviousEdit, IReviewService, KeepEdits, RestoreEdits, RevertEdits, REVIEW_VIEW } from '../common/review';

/** 묶음마다 몇 곳인지. 나온 차례대로 */
export const groupsOf = (hunks: readonly Hunk[]): ReadonlyMap<string, readonly Hunk[]> => Map.groupBy(hunks, (hunk) => hunk.group ?? '그 밖');

/** 문서 위의 막대: 몇 번째 고친 곳인지, 모두 승인, 묶음별 승인 */
export function ChangeBar({ model: { uri } }: DocumentLayerProps) {
  const reviews = useService(IReviewService);
  const commands = useService(ICommandService);
  const layout = useService(ILayoutService);
  const review = useObservable(reviews.reviewOf(uri));
  const active = useObservable(reviews.active);
  if (!review) return null;
  const { hunks, skipped } = review;
  const at = active?.uri === uri ? hunks.findIndex((hunk) => hunk.hunkId === active.hunkId) : -1;
  const groups = groupsOf(hunks);
  return (
    <Toolbar variant="bar" className="app-change-bar" aria-label="에이전트가 고친 곳">
      <Toolbar.Item render={<Pressable className="app-change-count" onClick={() => layout.showView(REVIEW_VIEW)} />}>
        {hunks.length > 0 && <>고친 곳 <b>{at < 0 ? hunks.length : `${at + 1}/${hunks.length}`}</b></>}
        {skipped.length > 0 && <small>건너뜀 {skipped.length}</small>}
      </Toolbar.Item>
      {hunks.length > 0 && (
        <>
          <Toolbar.Item render={<IconButton label="이전 고친 곳" onClick={() => commands.run(GoToPreviousEdit)} />}><Icon name="arrow-up" size={13} /></Toolbar.Item>
          <Toolbar.Item render={<IconButton label="다음 고친 곳" onClick={() => commands.run(GoToNextEdit)} />}><Icon name="arrow-down" size={13} /></Toolbar.Item>
        </>
      )}
      {groups.size > 1 &&
        [...groups].map(([group, own]) => (
          <Toolbar.Item key={group} render={<Button size="sm" variant="ghost" title={`${group}만 승인`} onClick={() => commands.run(KeepEdits, { uri, hunkIds: own.map((hunk) => hunk.hunkId) })} />}>{group} {own.length}</Toolbar.Item>
        ))}
      <span className="app-spacer" />
      {reviews.canRestore(uri) && <Toolbar.Item render={<Button size="sm" variant="ghost" onClick={() => commands.run(RestoreEdits, { uri })} />}>되살리기</Toolbar.Item>}
      {hunks.length > 0 && (
        <>
          <Toolbar.Item render={<Button size="sm" variant="outline" onClick={() => commands.run(RevertEdits, { uri })} />}>모두 거절</Toolbar.Item>
          <Toolbar.Item render={<Button size="sm" variant="primary" onClick={() => commands.run(KeepEdits, { uri })} />}>모두 승인</Toolbar.Item>
        </>
      )}
    </Toolbar>
  );
}
