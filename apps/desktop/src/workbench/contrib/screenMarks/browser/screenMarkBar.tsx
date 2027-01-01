import { Pressable } from 'design-kit/core/inputs/pressable';
import type { ScreenMark, SourceId, Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { AnswerScreenMark, GoToMark, IScreenMarksService, SetScreenMarkJobStatus } from '../common/screenMarks';

const groupOf = (mark: ScreenMark) => mark.group ?? mark.label;

/** 에이전트가 이 문서에 짚은 것. 묶음마다의 수, 고른 표시의 자세한 것, 작업별 끄기·이력으로 보내기 */
export function ScreenMarkBar({ uri, sourceId }: { uri: Uri | null; sourceId: SourceId | null }) {
  const service = useService(IScreenMarksService);
  const commands = useService(ICommandService);
  const marks = useObservable(service.of(uri, sourceId));
  const jobs = useObservable(service.jobs);
  const excluded = useObservable(service.excluded);
  const active = useObservable(service.active);
  if (marks.length === 0) return null;
  const groups = Map.groupBy(marks, groupOf);
  const picked = marks.find((mark) => mark.markId === active);
  const jobIds = [...new Set(marks.map((mark) => mark.taskId))];
  const ownJobs = jobIds.map((id) => jobs.find((job) => job.jobId === id)).filter((job) => job !== undefined);
  return (
    <Toolbar variant="bar" className="app-screen-marks" aria-label="에이전트가 짚은 곳">
      {[...groups].map(([name, own]) => {
        const left = own.filter((mark) => !excluded.has(mark.markId));
        const askable = own.some((mark) => mark.askable);
        return (
          <span key={name} className="app-screen-group" data-tone={own[0]!.tone}>
            <Toolbar.Item render={<Pressable className="app-screen-name" title={own[0]!.note ?? name} onClick={() => commands.run(GoToMark, { markId: own[(own.findIndex((mark) => mark.markId === active) + 1) % own.length]!.markId })} />}>
              {name} {left.length === own.length ? own.length : `${left.length}/${own.length}`}
            </Toolbar.Item>
            {askable && <Toolbar.Item render={<Button size="xs" variant="ghost" onClick={() => commands.run(AnswerScreenMark, { markIds: own.map((mark) => mark.markId), action: left.length > 0 ? 'exclude' : 'include' })} />}>{left.length > 0 ? '모두 빼기' : '모두 넣기'}</Toolbar.Item>}
          </span>
        );
      })}
      <span className="app-screen-job-actions">
        {ownJobs.map((job) => (
          <span key={job.jobId} className="app-screen-job-pair">
            {ownJobs.length > 1 && <small>{job.label}</small>}
            <Toolbar.Item render={<Button size="xs" variant="ghost" title="표시 끄기 (나중에 다시 켤 수 있습니다)" onClick={() => commands.run(SetScreenMarkJobStatus, { jobId: job.jobId, status: 'off' })} />}>끄기</Toolbar.Item>
            <Toolbar.Item render={<Button size="xs" variant="ghost" title="이 표시 작업을 이력으로 보냅니다" onClick={() => commands.run(SetScreenMarkJobStatus, { jobId: job.jobId, status: 'done' })} />}>이력으로</Toolbar.Item>
          </span>
        ))}
      </span>
      {picked && <PickedMark key={picked.markId} mark={picked} excluded={excluded.has(picked.markId)} />}
    </Toolbar>
  );
}

function PickedMark({ mark, excluded }: { mark: ScreenMark; excluded: boolean }) {
  const commands = useService(ICommandService);
  const [comment, setComment] = useState('');
  const send = () => {
    if (!comment.trim()) return;
    commands.run(AnswerScreenMark, { markIds: [mark.markId], action: 'comment', text: comment.trim() });
    setComment('');
  };
  return (
    <div className="app-screen-picked">
      <strong>{mark.label}</strong>
      {mark.note && <span>{mark.note}</span>}
      {mark.fields.map((field) => <span key={field.name} className="app-screen-field" data-state={field.state}>{field.name}: {field.value ?? (field.state === 'absent' ? '원문에 없음' : '빈칸')}</span>)}
      {mark.askable && (
        <>
          <Toolbar.Item render={<Button size="xs" variant="outline" onClick={() => commands.run(AnswerScreenMark, { markIds: [mark.markId], action: excluded ? 'include' : 'exclude' })} />}>{excluded ? '다시 넣기' : '빼기'}</Toolbar.Item>
          <Toolbar.Input render={<Input size="sm" />} aria-label="한마디" placeholder="한마디" value={comment} onChange={(event) => setComment(event.currentTarget.value)} onKeyDown={(event) => event.key === 'Enter' && !event.nativeEvent.isComposing && send()} />
        </>
      )}
    </div>
  );
}
