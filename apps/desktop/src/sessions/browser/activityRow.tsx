import type { Activity, ActivityItem, ActivityStatus, ImageId, Target } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Collapsible } from 'design-kit/core/layout/collapsible';
import { memo, useState, type ReactNode } from 'react';
import './activityRow.css';
import { useImage } from '../../base/browser/useImage';
import { useObservable } from '../../base/browser/useObservable';
import { ICommandService } from '../../platform/commands/common/commands';
import { useService } from '../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../workbench/browser/icons';
import { OpenDocument } from '../../workbench/services/editor/common/editorService';
import { ISourcesService } from '../../workbench/contrib/sources/common/sources';
import { ITaskViewService } from '../services/tasks/common/tasks';

const LOOKS: Readonly<Record<ActivityStatus, { label: string; tone: string; icon: string | null }>> = {
  queued: { label: '기다림', tone: 'muted', icon: 'pending' },
  asking: { label: '답을 기다림', tone: 'warning', icon: 'clock' },
  running: { label: '하는 중', tone: 'info', icon: null },
  retrying: { label: '다시 해 보는 중', tone: 'warning', icon: null },
  done: { label: '됨', tone: 'success', icon: 'check' },
  partial: { label: '일부만 됨', tone: 'warning', icon: 'check' },
  skipped: { label: '건너뜀', tone: 'muted', icon: 'blocked' },
  blocked: { label: '못 함', tone: 'danger', icon: 'close' },
  cancelled: { label: '멈춤', tone: 'muted', icon: 'blocked' },
};

export function StatusIcon({ status }: { status: ActivityStatus }) {
  const { label, tone, icon } = LOOKS[status];
  return <span className="app-status" data-tone={tone} title={label}>{icon ? <><Icon name={icon} size={14} /><span className="app-sr-only">{label}</span></> : <Spinner size="sm" label={label} />}</span>;
}

/** 누르면 그 자리로 간다. 갈 곳이 없으면 글만 */
export function TargetText({ target, children }: { target: Target | null; children: ReactNode }) {
  const commands = useService(ICommandService);
  if (!target || (target.uri === null && target.sourceId === null)) return <span>{children}</span>;
  return <Pressable variant="text" className="app-link" title={target.label} onClick={() => commands.run(OpenDocument, { target })}>{children}</Pressable>;
}

/** 줄에서는 높이 96px로 보인다. 선명한 화면에서도 이만하면 된다 */
const SMALL = 320;
const LARGE = 1_024;
/** 에이전트가 본 화면. 누르면 크게 본다 */
function Shot({ imageId, label }: { imageId: ImageId; label: string }) {
  const sources = useService(ISourcesService);
  const [large, setLarge] = useState(false);
  const small = useImage(sources, imageId, SMALL);
  const full = useImage(sources, large ? imageId : null, LARGE);
  const url = full ?? small;
  return url && <Pressable className="app-activity-shot" aria-expanded={large} title={label} onClick={() => setLarge(!large)}><img src={url} alt={label} /></Pressable>;
}
function Shots({ items }: { items: readonly ActivityItem[] }) {
  const shown = items.flatMap(({ imageId, label }) => (imageId ? [{ imageId, label }] : []));
  return shown.length > 0 && <div className="app-activity-shots">{shown.map((shot) => <Shot key={shot.imageId} {...shot} />)}</div>;
}

/** 에이전트가 한 일 한 줄. 펼치면 하나하나와, 그 아래에서 한 일이 보인다 */
export const ActivityRow = memo(function ActivityRow({ activity, action }: { activity: Activity; action?: ReactNode }) {
  const { callId, status, text, stage, done, total, items, reason, target } = activity;
  const { children } = useObservable(useService(ITaskViewService).rowOf(callId));
  const [isOpen, setIsOpen] = useState(false);
  const line = (
    <>
      <StatusIcon status={status} />
      <span className="app-activity-text">
        <TargetText target={target}>{text}</TargetText>
        {stage && <small> {stage}</small>}
        {total !== null && total > 0 && status === 'running' && <small> {done ?? 0}/{total}</small>}
      </span>
      {children.length > 0 && <Badge variant="accent">{children.length}</Badge>}
      {action}
    </>
  );
  const why = reason && <p className="app-activity-reason">{reason}</p>;
  if (items.length === 0 && children.length === 0) return <div className="app-activity" data-command={activity.command}><div className="app-activity-line">{line}</div>{why}</div>;
  // 본 화면은 펼치지 않아도 보인다
  return (
    <>
      <Collapsible className="app-activity" data-command={activity.command} open={isOpen} onOpenChange={setIsOpen}>
        {/* 줄 안에 다른 단추가 있어서, 줄의 빈 데를 눌러도 펼쳐지게 따로 받는다 */}
        <div className="app-activity-line" data-foldable onClick={({ target }) => !(target as Element).closest('button') && setIsOpen(!isOpen)}>{line}<Collapsible.Trigger render={<IconButton size="xs" label="자세히" />}><Icon name="chevron-right" size={14} /></Collapsible.Trigger></div>
        <Collapsible.Panel>
        {items.length > 0 && (
          <ul>
            {items.map((item, index) => <li key={index}><StatusIcon status={item.status} /><TargetText target={item.target}>{item.label}</TargetText>{item.note && <small>{item.note}</small>}</li>)}
          </ul>
        )}
        {children.length > 0 && <div className="app-activity-children">{children.map((child) => <ActivityRow key={child.callId} activity={child} />)}</div>}
        {why}
        </Collapsible.Panel>
      </Collapsible>
      <Shots items={items} />
    </>
  );
});

/** 줄 끝의 작은 단추. 줄을 펼치지 않는다 */
export function RowButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <Button size="xs" variant="ghost" onClick={(event) => { event.preventDefault(); onClick(); }}>{children}</Button>;
}
