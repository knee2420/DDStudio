import { ComposerPrimitive, groupPartByType, MessagePrimitive, useAuiState } from '@assistant-ui/react';
import { Button } from 'design-kit/core/inputs/button';
import { Brain, CornerDownRight, Wrench } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { ComposerAttachments, MessageAttachments } from './Attachments';
import { SlotsContext, useConversationState } from './context';
import { Markdown } from './Markdown';
import { AssistantActions, UserActions } from './MessageActions';
import { useMessages } from './messages';
import { ReplyBlocks } from './ReplyBlocks';
import { ToolStatus } from './ToolStatus';

/** 일하는 중에 사람이 전한 말 */
function Addition({ text }: { text: string }) {
  const m = useMessages();
  return (
    <div className="agent-addition">
      <CornerDownRight size={14} aria-label={m.addition} />
      <span className="agent-text">{text}</span>
    </div>
  );
}

function ToolCard({ callId }: { callId: string }) {
  const { renderTool } = useContext(SlotsContext);
  const { tools, messages } = useConversationState();
  const tool = tools.find((t) => t.callId === callId);
  if (!tool) {
    const addition = messages.flatMap((message) => message.parts).find((part) => part.type === 'addition' && part.id === callId);
    return addition?.type === 'addition' ? <Addition text={addition.text} /> : null;
  }
  if (renderTool) return renderTool(tool);
  return (
    <div className="agent-tool-card">
      <Wrench size={14} aria-hidden />
      <span className="agent-tool-name">{tool.name}</span>
      <ToolStatus status={tool.status} />
      {tool.error && <span className="agent-error">{tool.error}</span>}
    </div>
  );
}

/** 처음에는 접혀 있다. 도구 실행은 사용자가 알아야 하므로 여기에 넣지 않는다 */
function Thought({ running, children }: { running: boolean; children: ReactNode }) {
  const m = useMessages();
  return (
    <details className="agent-thought">
      <summary>
        <Brain size={14} aria-hidden />
        {running ? m.thinking : m.thought}
      </summary>
      {children}
    </details>
  );
}

const groupBy = groupPartByType({ reasoning: ['group-thought'] });

/** 사용자가 쓴 글은 쓴 그대로 보인다 */
const Parts = ({ markdown, thinking = false }: { markdown?: boolean; thinking?: boolean }) => {
  return (
    <MessagePrimitive.GroupedParts groupBy={groupBy}>
      {({ part, children }) => {
        switch (part.type) {
          case 'group-thought':
            return <Thought running={thinking || part.status.type === 'running'}>{children}</Thought>;
          case 'text':
          case 'reasoning':
            return markdown ? <Markdown /> : <p className="agent-text">{part.text}</p>;
          case 'tool-call':
            return <ToolCard callId={part.toolCallId} />;
          default:
            return <></>;
        }
      }}
    </MessagePrimitive.GroupedParts>
  );
};

const QuotedText = () => <MessagePrimitive.Quote>{({ text }) => <blockquote className="agent-quote">{text}</blockquote>}</MessagePrimitive.Quote>;

export function UserMessage({ id }: { id: string }) {
  const m = useMessages();
  const { renderExtra } = useContext(SlotsContext);
  const extra = useConversationState().messages.find((item) => item.id === id)?.extra;
  const editing = useAuiState((s) => s.message.composer.isEditing);
  if (editing) {
    return (
      <MessagePrimitive.Root className="agent-message" data-role="user" data-editing="">
        <ComposerPrimitive.Root className="agent-edit">
          <ComposerAttachments />
          <ComposerPrimitive.Input className="agent-input" aria-label={m.editLabel} autoFocus />
          <div className="agent-row">
            <ComposerPrimitive.Cancel asChild><Button size="sm" variant="ghost">{m.cancel}</Button></ComposerPrimitive.Cancel>
            <ComposerPrimitive.Send asChild><Button size="sm" variant="primary">{m.resend}</Button></ComposerPrimitive.Send>
          </div>
        </ComposerPrimitive.Root>
      </MessagePrimitive.Root>
    );
  }
  return (
    <MessagePrimitive.Root className="agent-message" data-role="user">
      <div className="agent-bubble">
        <QuotedText />
        <MessageAttachments />
        {extra !== undefined && renderExtra?.(extra)}
        <Parts />
      </div>
      <UserActions />
    </MessagePrimitive.Root>
  );
}

export function AssistantMessage({ id }: { id: string }) {
  const m = useMessages();
  const { renderReplyFooter } = useContext(SlotsContext);
  const message = useConversationState().messages.find((item) => item.id === id);
  const isRunning = message !== undefined && !message.end;
  const isThinking = isRunning && message.parts.at(-1)?.type === 'reasoning';
  return (
    <MessagePrimitive.Root className="agent-message" data-role="assistant">
      <ReplyBlocks message={message}><Parts markdown thinking={isThinking} /></ReplyBlocks>
      {message?.end === 'cancelled' && <span className="agent-note">{m.cancelled}</span>}
      {message?.end === 'failed' && (
        <span className="agent-error" role="alert">
          {m.failed}
          {message.error && `: ${message.error}`}
        </span>
      )}
      {message?.end && renderReplyFooter?.(message)}
      {message?.end && <AssistantActions message={message} />}
    </MessagePrimitive.Root>
  );
}
