import type { ConversationId, Target } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import type { TaskItem, TaskSummary } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { locate } from '../../../../editor/common/anchors';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { Icon } from '../../../../workbench/browser/icons';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { GetAskedPlaces } from '../../../../platform/quickAsk/common/quickAsk';
import { getTaskLook } from '../../../../workbench/common/taskLooks';
import { OpenDocument } from '../../../../workbench/services/editor/common/editorService';
import { ITextFileService } from '../../../../workbench/services/textfile/common/textfiles';
import { OpenConversation } from '../../../services/conversations/common/conversations';
import { IChatService } from '../../chat/common/chatService';
import { IBackgroundTasksService, type TaskDetail } from '../common/backgroundTasks';

const STATUS: Readonly<Record<TaskItem['status'], { text: string; variant: 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | 'outline' }>> = {
  waiting: { text: '기다림', variant: 'outline' },
  running: { text: '하는 중', variant: 'accent' },
  paused: { text: '딸린 일 기다림', variant: 'neutral' },
  asking: { text: '확인 필요', variant: 'warning' },
  retrying: { text: '곧 다시', variant: 'warning' },
  stopping: { text: '멈추는 중', variant: 'warning' },
  done: { text: '됨', variant: 'success' },
  partial: { text: '일부만 됨', variant: 'warning' },
  failed: { text: '안 됨', variant: 'danger' },
  stopped: { text: '멈춤', variant: 'neutral' },
  interrupted: { text: '끊김', variant: 'danger' },
};
export const TaskStatus = ({ status }: { status: TaskItem['status'] }) => <Badge variant={STATUS[status].variant}>{STATUS[status].text}</Badge>;

/** 실패는 알림으로 */
export function useAct(): (work: Promise<unknown>) => void {
  const notifications = useService(INotificationService);
  return (work) => void work.catch((error: unknown) => notifications.error(error));
}

/** 작업 하나와 그 항목. 바뀔 때마다 다시 받는다. 지워졌으면 null, 아직이면 undefined */
export function useTaskDetail(jobId: string): TaskDetail | null | undefined {
  const tasks = useService(IBackgroundTasksService);
  const [detail, setDetail] = useState<TaskDetail | null | undefined>(undefined);
  useEffect(() => {
    let turn = 0;
    const read = () => {
      const mine = (turn += 1);
      // 못 받으면 보이던 것을 그대로 둔다. 다음에 바뀔 때 다시 받는다
      tasks.detail(jobId).then((next) => mine === turn && setDetail(next), () => undefined);
    };
    read();
    const subscription = tasks.onDidChange((ids) => ids.has(jobId) && read());
    return () => {
      turn = -1;
      subscription.dispose();
    };
  }, [tasks, jobId]);
  return detail;
}

/** 이 작업이 묻고 있는 것. 답은 사람만 한다 */
export function TaskQuestions({ jobId, kind }: { jobId: string; kind: string }) {
  const detail = useTaskDetail(jobId);
  const tasks = useService(IBackgroundTasksService);
  const act = useAct();
  const Question = getTaskLook(kind)?.Question;
  return detail?.items.filter(({ status }) => status === 'asking').map((item) => (
    <section key={`${item.id}:${item.question}`} className="app-task-question" aria-label={item.question ?? '확인 필요'}>
      {Question ? <Question jobId={jobId} item={item} onAnswer={(value) => act(tasks.answer(item.id, value))} /> : <p>{item.question}</p>}
    </section>
  ));
}

/** 누가, 어디에서 맡겼는지 */
export function AskedBy({ job }: { job: Pick<TaskSummary, 'id' | 'taskId' | 'sessionId' | 'finishedAt' | 'seen'> }) {
  const tasks = useService(IBackgroundTasksService);
  // 가서 보았으면 새 결과가 아니다. 못 적어도 다음에 볼 때 다시 적는다
  const onGo = () => void (job.finishedAt !== null && !job.seen && tasks.markSeen(job.id).catch(() => undefined));
  return (
    <>
      {job.taskId === null && <AskedPlace job={job} onGo={onGo} />}
      {(job.sessionId !== null || job.taskId !== null) && <AskedConversation sessionId={job.sessionId} onGo={onGo} />}
    </>
  );
}

/** 문서에서 바로 시킨 것이면 그 자리로 간다 */
function AskedPlace({ job: { id, finishedAt }, onGo }: { job: Pick<TaskSummary, 'id' | 'finishedAt'>; onGo: () => void }) {
  const channel = useService(IWorkbenchChannel);
  const commands = useService(ICommandService);
  const texts = useService(ITextFileService);
  const act = useAct();
  const [places, setPlaces] = useState<readonly Target[]>([]);
  // 끝나면 바뀐 글의 자리가 더해진다
  useEffect(() => {
    let isOver = false;
    channel.call(GetAskedPlaces, { jobId: id }).then((found) => !isOver && setPlaces(found.places), () => undefined);
    return () => void (isOver = true);
  }, [channel, id, finishedAt]);
  const last = places.at(-1);
  if (!last) return <span>직접 맡김</span>;
  /** 되돌렸으면 새 글은 없고 처음 글이 있다 */
  const go = async () => {
    onGo();
    const { uri } = last;
    const reference = uri !== null && places.length > 1 ? await texts.acquire(uri) : null;
    try {
      const target = places.find(({ anchor }) => reference && anchor && locate(uri!, reference.model.text, anchor)) ?? last;
      await commands.run(OpenDocument, { target });
    } finally {
      reference?.dispose();
    }
  };
  return <Button size="xs" variant="outline" title={`${last.label}의 시킨 자리로 가기`} aria-label={`${last.label}의 시킨 자리로 가기`} onClick={() => act(go())}><Icon name="file" size={12} /> 시킨 자리</Button>;
}

/** 이 일이 딸린 세션으로 간다. 지웠거나 다른 작업 폴더의 것이면 그렇다고 알린다 */
function AskedConversation({ sessionId, onGo }: { sessionId: ConversationId | null; onGo: () => void }) {
  const commands = useService(ICommandService);
  const list = useObservable(useService(IChatService).list);
  // 아직 목록을 받지 못했다
  if (!list) return null;
  if (sessionId === null || !list.getState().items.some(({ id }) => id === sessionId)) return <small title="지웠거나 다른 작업 폴더에서 한 대화입니다">이 폴더에 없는 대화</small>;
  return <Button size="xs" variant="outline" onClick={() => (onGo(), commands.run(OpenConversation, { conversationId: sessionId }))}><Icon name="chat" size={12} /> 대화 열기</Button>;
}
