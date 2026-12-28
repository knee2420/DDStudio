import type { Answer, Ask, TaskId } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { AnswerApproval, AnswerQuestion, IAskService } from '../../../services/asks/common/asks';

const TITLES: Readonly<Record<Ask['kind'], string>> = { permission: '허락이 필요합니다', question: '물어볼 것이 있습니다', limit: '한도에 닿았습니다' };

/** 사람의 답을 기다리는 것. 먼저 물은 것부터 하나씩 */
export function AskCard({ taskId }: { taskId: TaskId }) {
  const asks = useObservable(useService(IAskService).pending).filter((ask) => ask.taskId === taskId);
  const [ask] = asks;
  if (!ask) return null;
  return <Card key={ask.askId} ask={ask} waiting={asks.length - 1} />;
}

function Card({ ask: { askId, kind, text, why, choices, allowText }, waiting }: { ask: Ask; waiting: number }) {
  const commands = useService(ICommandService);
  const [own, setOwn] = useState('');
  const [sent, setSent] = useState(false);
  const notifications = useService(INotificationService);
  const answer = (given: Partial<Answer>) => {
    setSent(true);
    commands.execute(kind === 'question' ? AnswerQuestion : AnswerApproval, { answer: { askId, choiceIds: [], text: null, skipped: false, ...given } }).catch((error: unknown) => {
      setSent(false);
      notifications.error(error, '답을 전하지 못했습니다');
    });
  };
  return (
    <section className="app-ask" role="alertdialog" aria-label={TITLES[kind]}>
      <b>{TITLES[kind]}{waiting > 0 && <small> · 뒤에 {waiting}개 더</small>}</b>
      <p>{text}</p>
      {why && <small>{why}</small>}
      <div className="app-ask-choices">
        {choices.map(({ id, label, detail, recommended }) => (
          <Button key={id} size="sm" variant={recommended ? 'primary' : 'outline'} disabled={sent} title={detail || undefined} onClick={() => answer({ choiceIds: [id] })}>{label}</Button>
        ))}
        {kind === 'question' && <Button size="sm" variant="ghost" disabled={sent} title="에이전트가 스스로 정합니다" onClick={() => answer({ skipped: true })}>건너뛰기</Button>}
      </div>
      {allowText && (
        <form onSubmit={(event) => { event.preventDefault(); if (own.trim()) answer({ text: own.trim() }); }}>
          <Input size="sm" aria-label="직접 쓰기" placeholder="직접 쓰기" value={own} onValueChange={setOwn} />
          <Button size="sm" type="submit" variant="outline" disabled={sent || !own.trim()}>답하기</Button>
        </form>
      )}
    </section>
  );
}
