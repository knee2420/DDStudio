import {
  AuiIf,
  ComposerPrimitive,
  QueueItemPrimitive,
  unstable_useMentionAdapter,
  unstable_useSlashCommandAdapter,
  type Unstable_DirectiveFormatter,
} from '@assistant-ui/react';
import { Button } from 'design-kit/core/inputs/button';
import { ArrowUp, ListPlus, Mic, MicOff, Paperclip, Square, X } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { ComposerAttachments } from './Attachments';
import { useConversationState } from './context';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

/** 입력창에 / 를 치면 고르는 명령 */
export interface AgentCommand {
  id: string;
  label: string;
  description?: string;
  run: () => void;
}
/** 입력창에 @ 를 치면 고르는 대상. 고르면 `@label`이 글에 들어간다 */
export interface MentionTarget {
  id: string;
  label: string;
  description?: string;
}

const plainMention: Unstable_DirectiveFormatter = {
  serialize: (item) => `@${item.label}`,
  parse: (text) => [{ kind: 'text', text }],
};
const NOTHING: never[] = [];

function TriggerItems({ label }: { label: string }) {
  return (
    <ComposerPrimitive.TriggerPopoverItems aria-label={label}>
      {(items) =>
        items.map((item, index) => (
          <ComposerPrimitive.TriggerPopoverItem key={item.id} item={item} index={index} className="agent-trigger-item">
            <span>{item.label}</span>
            {item.description && <span className="agent-note">{item.description}</span>}
          </ComposerPrimitive.TriggerPopoverItem>
        ))
      }
    </ComposerPrimitive.TriggerPopoverItems>
  );
}

function Triggers({ commands, mentions, children }: { commands: readonly AgentCommand[]; mentions: readonly MentionTarget[]; children: ReactNode }) {
  const m = useMessages();
  const slash = unstable_useSlashCommandAdapter({
    commands: useMemo(() => commands.map(({ id, label, description, run }) => ({ id, label, description, execute: run })), [commands]),
    removeOnExecute: true,
  });
  const mention = unstable_useMentionAdapter({
    items: useMemo(() => mentions.map((item) => ({ ...item, type: 'mention' })), [mentions]),
    includeModelContextTools: false,
    formatter: plainMention,
  });
  return (
    <ComposerPrimitive.TriggerPopoverRoot>
      <div className="agent-composer-area">
        {commands.length > 0 && (
          <ComposerPrimitive.TriggerPopover char="/" adapter={slash.adapter} className="agent-trigger">
            <ComposerPrimitive.TriggerPopover.Action {...slash.action} />
            <TriggerItems label={m.commands} />
          </ComposerPrimitive.TriggerPopover>
        )}
        {mentions.length > 0 && (
          <ComposerPrimitive.TriggerPopover char="@" adapter={mention.adapter} className="agent-trigger">
            <ComposerPrimitive.TriggerPopover.Directive {...mention.directive} />
            <TriggerItems label={m.mentions} />
          </ComposerPrimitive.TriggerPopover>
        )}
        {children}
      </div>
    </ComposerPrimitive.TriggerPopoverRoot>
  );
}

function Queue() {
  const m = useMessages();
  const { queue } = useConversationState();
  if (queue.length === 0) return null;
  return (
    <ul className="agent-queue" aria-label={m.queue}>
      <ComposerPrimitive.Queue>
        {({ queueItem }) => (
          <li key={queueItem.id}>
            <span className="agent-queue-text"><QueueItemPrimitive.Text /></span>
            <QueueItemPrimitive.Steer asChild><Button size="xs" variant="ghost">{m.sendNow}</Button></QueueItemPrimitive.Steer>
            <QueueItemPrimitive.Remove asChild><IconButton label={m.removeQueued} icon={X} /></QueueItemPrimitive.Remove>
          </li>
        )}
      </ComposerPrimitive.Queue>
    </ul>
  );
}

export interface ComposerProps {
  commands?: readonly AgentCommand[];
  mentions?: readonly MentionTarget[];
}

export function Composer({ commands = NOTHING, mentions = NOTHING }: ComposerProps) {
  const m = useMessages();
  const running = useConversationState().phase !== 'idle';
  return (
    <Triggers commands={commands} mentions={mentions}>
      <Queue />
      <ComposerPrimitive.Root>
        <ComposerPrimitive.AttachmentDropzone className="agent-composer">
          <ComposerPrimitive.Quote className="agent-composer-quote">
            <ComposerPrimitive.QuoteText className="agent-quote" />
            <ComposerPrimitive.QuoteDismiss asChild><IconButton label={m.removeQuote} icon={X} /></ComposerPrimitive.QuoteDismiss>
          </ComposerPrimitive.Quote>
          <ComposerAttachments />
          <ComposerPrimitive.Input className="agent-input" aria-label={m.inputLabel} placeholder={m.inputPlaceholder} rows={1} />
          <div className="agent-row">
            <ComposerPrimitive.AddAttachment asChild><IconButton label={m.attach} icon={Paperclip} /></ComposerPrimitive.AddAttachment>
            <AuiIf condition={(s) => s.thread.capabilities.dictation && !s.composer.dictation}>
              <ComposerPrimitive.Dictate asChild><IconButton label={m.dictate} icon={Mic} /></ComposerPrimitive.Dictate>
            </AuiIf>
            <AuiIf condition={(s) => !!s.composer.dictation}>
              <ComposerPrimitive.StopDictation asChild><IconButton label={m.stopDictating} icon={MicOff} variant="danger" /></ComposerPrimitive.StopDictation>
            </AuiIf>
            <span className="agent-spacer" />
            {running && <ComposerPrimitive.Cancel asChild><IconButton label={m.stop} icon={Square} variant="outline" /></ComposerPrimitive.Cancel>}
            <ComposerPrimitive.Send asChild>
              <IconButton label={running ? m.addToQueue : m.send} icon={running ? ListPlus : ArrowUp} variant={running ? 'outline' : 'primary'} />
            </ComposerPrimitive.Send>
          </div>
        </ComposerPrimitive.AttachmentDropzone>
      </ComposerPrimitive.Root>
    </Triggers>
  );
}
