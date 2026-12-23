import { ComposerPrimitive, MessagePrimitive, ThreadPrimitive } from '@assistant-ui/react';
import { Button } from 'design-kit/core/inputs/button';
import { Spinner } from 'design-kit/core/display/spinner';
import { ArrowUp, Square, Wrench } from 'lucide-react';
import './agentUi.css';
import { ApprovalBar } from './ApprovalBar';
import { useConversationState } from './context';
import { useMessages } from './messages';
import { ToolStatus } from './ToolStatus';

function ToolCard({ callId }: { callId: string }) {
  const tool = useConversationState().tools.find((t) => t.callId === callId);
  if (!tool) return null;
  return (
    <div className="agent-tool-card">
      <Wrench size={14} aria-hidden />
      <span className="agent-tool-name">{tool.name}</span>
      <ToolStatus status={tool.status} />
      {tool.error && <span className="agent-error">{tool.error}</span>}
    </div>
  );
}

function Message({ id, role }: { id: string; role: string }) {
  const m = useMessages();
  const message = useConversationState().messages.find((item) => item.id === id);
  return (
    <MessagePrimitive.Root className="agent-message" data-role={role}>
      <MessagePrimitive.Parts>
        {({ part }) => {
          if (part.type === 'text') return <p className="agent-text">{part.text}</p>;
          if (part.type === 'tool-call') return <ToolCard callId={part.toolCallId} />;
          return null;
        }}
      </MessagePrimitive.Parts>
      {role === 'assistant' && message && !message.end && message.parts.length === 0 && <Spinner size="sm" label={m.thinking} />}
      {message?.end === 'cancelled' && <span className="agent-note">{m.cancelled}</span>}
      {message?.end === 'failed' && (
        <span className="agent-error" role="alert">
          {m.failed}
          {message.error && `: ${message.error}`}
        </span>
      )}
    </MessagePrimitive.Root>
  );
}

/** 대화 목록 + 승인 바 + 입력창 */
export function AgentThread() {
  const m = useMessages();
  const { phase, messages } = useConversationState();
  return (
    <ThreadPrimitive.Root className="agent-thread" aria-label={m.thread} role="region">
      <ThreadPrimitive.Viewport className="agent-viewport">
        {messages.length === 0 && <p className="agent-empty">{m.empty}</p>}
        <ThreadPrimitive.Messages>{({ message }) => <Message id={message.id} role={message.role} />}</ThreadPrimitive.Messages>
      </ThreadPrimitive.Viewport>
      <ApprovalBar />
      <ComposerPrimitive.Root className="agent-composer">
        <ComposerPrimitive.Input className="agent-input" aria-label={m.inputLabel} placeholder={m.inputPlaceholder} rows={1} />
        {phase === 'idle' ? (
          <ComposerPrimitive.Send asChild>
            <Button size="sm" variant="primary" aria-label={m.send}>
              <ArrowUp size={16} />
            </Button>
          </ComposerPrimitive.Send>
        ) : (
          <ComposerPrimitive.Cancel asChild>
            <Button size="sm" variant="outline" aria-label={m.stop}>
              <Square size={14} />
            </Button>
          </ComposerPrimitive.Cancel>
        )}
      </ComposerPrimitive.Root>
    </ThreadPrimitive.Root>
  );
}
