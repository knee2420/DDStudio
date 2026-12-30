import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import type { TaskItem } from '../../../../platform/backgroundTasks/common/backgroundTasks';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { SCOPE_LABELS, SignInForTask, WebQuestion } from '../common/webCrawl';

/** 크롤러의 물음. 답은 사람만 한다. 에이전트에게는 답하는 도구가 없다 */
export function WebQuestionCard({ jobId, item, onAnswer }: { jobId: string; item: TaskItem; onAnswer: (value: unknown) => void }) {
  const channel = useService(IWorkbenchChannel);
  const notifications = useService(INotificationService);
  const [signIn, setSignIn] = useState<'before' | 'open' | 'closed'>('before');
  const question = WebQuestion.safeParse(item.questionDetail).data;
  if (!question) return <p>{item.question}</p>;
  const sites = question.sites.join(', ');
  const say = (allow: readonly string[], always = false) => onAnswer({ allow, always });
  if (question.kind === 'login') {
    const open = () => {
      setSignIn('open');
      channel.call(SignInForTask, { jobId, itemId: item.id }).then(
        () => setSignIn('closed'),
        (error: unknown) => {
          setSignIn('before');
          notifications.error(error);
        },
      );
    };
    return (
      <>
        <strong>{sites}에 로그인할까요?</strong>
        <p>{question.pages}쪽이 로그인해야 보입니다. 비밀번호는 사이트의 창에만 넣고, 앱과 에이전트는 보지 않습니다.</p>
        <div className="app-task-actions">
          <Button size="xs" variant="outline" disabled={signIn === 'open'} onClick={open}>로그인 창 열기</Button>
          <Button size="xs" variant="primary" disabled={signIn !== 'closed'} onClick={() => say(question.sites)}>로그인했으니 이어서 읽기</Button>
          <Button size="xs" variant="ghost" onClick={() => say([])}>건너뛰기</Button>
        </div>
      </>
    );
  }
  return (
    <>
      <strong>{sites}을(를) 읽어도 될까요?</strong>
      <p>{question.moved && '읽던 페이지가 이곳으로 보냈습니다. '}{SCOPE_LABELS[question.scope]}, 모두 {question.maxPages}쪽까지. 로그인하지 않고 읽습니다.</p>
      <div className="app-task-actions">
        <Button size="xs" variant="primary" onClick={() => say(question.sites)}>이번만 허락</Button>
        <Button size="xs" variant="outline" onClick={() => say(question.sites, true)}>앞으로도 허락</Button>
        <Button size="xs" variant="ghost" onClick={() => say([])}>안 됨</Button>
      </div>
    </>
  );
}
