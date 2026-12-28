import { SelectionToolbarPrimitive, SuggestionPrimitive, ThreadPrimitive } from '@assistant-ui/react';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { ArrowDown, TextQuote } from 'lucide-react';
import type { ReactNode } from 'react';
import './agentUi.css';
import { ApprovalBar } from './ApprovalBar';
import { Composer, type ComposerProps } from './Composer';
import { useConversationState } from './context';
import { IconButton } from './IconButton';
import { AssistantMessage, UserMessage } from './Message';
import { useMessages } from './messages';

function Welcome() {
  const m = useMessages();
  return (
    <div className="agent-empty">
      <p>{m.empty}</p>
      <div className="agent-suggestions" role="group" aria-label={m.suggestions}>
        <ThreadPrimitive.Suggestions>
          {() => (
            <SuggestionPrimitive.Trigger send className="agent-suggestion">
              <strong><SuggestionPrimitive.Title /></strong>
              <span className="agent-note"><SuggestionPrimitive.Description /></span>
            </SuggestionPrimitive.Trigger>
          )}
        </ThreadPrimitive.Suggestions>
      </div>
    </div>
  );
}

export interface AgentThreadProps extends ComposerProps {
  /** 대화가 비었을 때. 없으면 추천 질문을 보인다 */
  empty?: ReactNode;
  /** 입력창 바로 위. 물음, 할 일 목록처럼 늘 보여야 하는 것 */
  aboveComposer?: ReactNode;
  /** 실행 중 고정 상태 줄 표시 여부. 앱이 자체 진행 트레이를 쓰면 false로 끈다 (기본 true) */
  showRunningStatus?: boolean;
}

/** 대화 목록 + 승인 바 + 입력창 */
export function AgentThread({ empty, aboveComposer, showRunningStatus = true, ...props }: AgentThreadProps) {
  const m = useMessages();
  const { messages, loading, phase } = useConversationState();
  return (
    <ThreadPrimitive.Root className="agent-thread" aria-label={m.thread} role="region">
      <div className="agent-scroll">
        <ThreadPrimitive.Viewport className="agent-viewport">
          {loading && <Spinner label={m.loading} />}
          {messages.length === 0 && !loading && (empty ?? <Welcome />)}
          <ThreadPrimitive.Messages>
            {({ message }) => (message.role === 'user' ? <UserMessage id={message.id} /> : <AssistantMessage id={message.id} />)}
          </ThreadPrimitive.Messages>
        </ThreadPrimitive.Viewport>
        <ThreadPrimitive.ScrollToBottom asChild>
          <IconButton className="agent-to-bottom" label={m.scrollToBottom} icon={ArrowDown} variant="outline" />
        </ThreadPrimitive.ScrollToBottom>
      </div>
      <SelectionToolbarPrimitive.Root className="agent-selection">
        <SelectionToolbarPrimitive.Quote asChild>
          <Button size="sm" variant="ghost"><TextQuote size={14} aria-hidden />{m.quote}</Button>
        </SelectionToolbarPrimitive.Quote>
      </SelectionToolbarPrimitive.Root>
      {showRunningStatus && phase === 'running' && (
        <div className="agent-running" role="status">
          <Spinner size="sm" label={m.thinking} />
          <span>{m.thinking}</span>
        </div>
      )}
      {aboveComposer}
      <ApprovalBar />
      <Composer {...props} />
    </ThreadPrimitive.Root>
  );
}
