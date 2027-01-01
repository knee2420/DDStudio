import './screenMarkFooter.css';
import { Button } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { GoToMark, IScreenMarksService, SetScreenMarkJobStatus } from '../../../../workbench/contrib/screenMarks/common/screenMarks';
import { registerReplyFooter } from '../../../browser/chatExtensions';
import { IChatService } from '../../chat/common/chatService';

/** 답변에 연결된 작업(job)의 화면 표시를 켜고 끄고 이력(done)으로 보낸다 */
function ScreenMarkJobFooter({ messageId }: { messageId: string }) {
  const chat = useService(IChatService);
  const service = useService(IScreenMarksService);
  const commands = useService(ICommandService);
  const jobId = chat.taskOf(messageId);
  const job = useObservable(service.jobs).find((each) => each.jobId === jobId);
  if (!job || job.marks.length === 0) return null;

  const isOn = job.status === 'on';
  const isDone = job.status === 'done';
  const stateLabel = isOn ? '켜짐' : isDone ? '이력' : '꺼짐';
  return (
    <span className="app-reply-marks" data-status={job.status} role="group" aria-label="이 답변의 문서 표시">
      <Pressable variant="text" className="app-reply-marks-jump" title="표시된 문서 자리로 이동" onClick={() => commands.run(GoToMark, { jobId: job.jobId })}>
        표시 {job.marks.length}곳 · {stateLabel}
      </Pressable>
      <Button size="xs" variant={isOn ? 'subtle' : 'outline'} onClick={() => commands.run(SetScreenMarkJobStatus, { jobId: job.jobId, status: isOn ? 'off' : 'on' })}>
        {isOn ? '끄기' : isDone ? '다시 켜기' : '켜기'}
      </Button>
      {!isDone && (
        <Button size="xs" variant="ghost" title="표시를 끄고 이력으로 보냅니다" onClick={() => commands.run(SetScreenMarkJobStatus, { jobId: job.jobId, status: 'done' })}>
          이력으로
        </Button>
      )}
    </span>
  );
}

registerReplyFooter({ id: 'screenMarks', order: 0.5, component: ScreenMarkJobFooter });
