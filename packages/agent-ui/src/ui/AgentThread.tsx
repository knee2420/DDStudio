import { SelectionToolbarPrimitive, SuggestionPrimitive, ThreadPrimitive } from '@assistant-ui/react';
import { Button } from 'design-kit/core/inputs/button';
import { ArrowDown, TextQuote } from 'lucide-react';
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

/** 대화 목록 + 승인 바 + 입력창 */
export function AgentThread(props: ComposerProps) {
  const m = useMessages();
  const { messages } = useConversationState();
  return (
    <ThreadPrimitive.Root className="agent-thread" aria-label={m.thread} role="region">
      <div className="agent-scroll">
        <ThreadPrimitive.Viewport className="agent-viewport">
          {messages.length === 0 && <Welcome />}
          <ThreadPrimitive.Messages>
            {({ message }) => (message.role === 'user' ? <UserMessage /> : <AssistantMessage id={message.id} />)}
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
      <ApprovalBar />
      <Composer {...props} />
    </ThreadPrimitive.Root>
  );
}
