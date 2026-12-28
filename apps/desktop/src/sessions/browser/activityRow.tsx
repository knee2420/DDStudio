import type { Activity, ActivityStatus, Target } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import type { ReactNode } from 'react';
import './activityRow.css';
import { useObservable } from '../../base/browser/useObservable';
import { ICommandService } from '../../platform/commands/common/commands';
import { useService } from '../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../workbench/browser/icons';
import { OpenDocument } from '../../workbench/services/editor/common/editorService';
import { agentOfCall, ITaskViewService } from '../services/tasks/common/tasks';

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
  return <button type="button" className="app-link" title={target.label} onClick={() => commands.run(OpenDocument, { target })}>{children}</button>;
}

/** 에이전트가 한 일 한 줄. 펼치면 하나하나와, 그 아래에서 한 일이 보인다 */
export function ActivityRow({ activity, action }: { activity: Activity; action?: ReactNode }) {
  const { callId, taskId, status, text, stage, done, total, items, reason, target } = activity;
  const { activities } = useObservable(useService(ITaskViewService).viewOf(taskId));
  const helper = agentOfCall(callId);
  const children = activities.filter((each) => each.parentCallId === callId || (each.agentId === helper && each.parentCallId === null));
  const line = (
    <>
      <StatusIcon status={status} />
      <span className="app-activity-text">
        <TargetText target={target}>{text}</TargetText>
        {stage && <small> {stage}</small>}
        {total !== null && total > 0 && status === 'running' && <small> {done ?? 0}/{total}</small>}
      </span>
      {children.length > 0 && <span className="app-count">{children.length}</span>}
      {action}
    </>
  );
  const why = reason && <p className="app-activity-reason">{reason}</p>;
  if (items.length === 0 && children.length === 0) return <div className="app-activity" data-command={activity.command}><div className="app-activity-line">{line}</div>{why}</div>;
  return (
    <details className="app-activity" data-command={activity.command}>
      <summary className="app-activity-line">{line}<Icon name="chevron-right" size={14} /></summary>
      {items.length > 0 && (
        <ul>
          {items.map((item, index) => <li key={index}><StatusIcon status={item.status} /><TargetText target={item.target}>{item.label}</TargetText>{item.note && <small>{item.note}</small>}</li>)}
        </ul>
      )}
      {children.length > 0 && <div className="app-activity-children">{children.map((child) => <ActivityRow key={child.callId} activity={child} />)}</div>}
      {why}
    </details>
  );
}

/** 줄 끝의 작은 단추. 줄을 펼치지 않는다 */
export function RowButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <Button size="xs" variant="ghost" onClick={(event) => { event.preventDefault(); onClick(); }}>{children}</Button>;
}
