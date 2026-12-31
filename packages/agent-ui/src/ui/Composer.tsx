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
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { indexMentions, MAX_MENTION_RESULTS, searchMentions } from '../headless/mentions';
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
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!listEl) return;
    const scrollHighlighted = () => {
      listEl.querySelector<HTMLElement>('[data-highlighted]')?.scrollIntoView?.({ block: 'nearest' });
    };
    scrollHighlighted();
    const observer = new MutationObserver(scrollHighlighted);
    observer.observe(listEl, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-highlighted'] });
    return () => observer.disconnect();
  }, [listEl]);

  return (
    <ComposerPrimitive.TriggerPopoverItems ref={setListEl} aria-label={label}>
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

function Triggers({ commands, mentions, onMention, children }: { commands: readonly AgentCommand[]; mentions: readonly MentionTarget[]; onMention?: (target: MentionTarget) => void; children: ReactNode }) {
  const m = useMessages();
  const slash = unstable_useSlashCommandAdapter({
    commands: useMemo(() => commands.map(({ id, label, description, run }) => ({ id, label, description, execute: run })), [commands]),
    removeOnExecute: true,
  });
  const indexedMentions = useMemo(
    () => indexMentions(mentions.map((item) => ({ ...item, type: 'mention' }))),
    [mentions],
  );
  const mentionById = useMemo(() => new Map(mentions.map((item) => [item.id, item])), [mentions]);
  const mention = unstable_useMentionAdapter({
    items: NOTHING,
    includeModelContextTools: false,
    formatter: plainMention,
    onInserted: (item) => {
      const target = mentionById.get(item.id);
      if (target) onMention?.(target);
    },
  });
  const mentionAdapter = useMemo<typeof mention.adapter>(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (query) => searchMentions(indexedMentions, query, MAX_MENTION_RESULTS),
    }),
    [indexedMentions],
  );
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
          <ComposerPrimitive.TriggerPopover char="@" adapter={mentionAdapter} className="agent-trigger">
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
  /** 비었을 때 보일 안내 */
  placeholder?: string;
  commands?: readonly AgentCommand[];
  mentions?: readonly MentionTarget[];
  /** 언급할 대상을 골랐을 때. 글에 들어간 뒤에 부른다 */
  onMention?: (target: MentionTarget) => void;
  /** 글 위에 놓는 것. 붙인 조각 */
  top?: ReactNode;
  /** 글 아래 왼쪽, 첨부 단추 옆에 놓는 것. 모델 고르기 */
  tools?: ReactNode;
  /** 글 아래 오른쪽, 보내기 왼쪽에 놓는 것. 권한 고르기 */
  rightTools?: ReactNode;
  /** 주면 고르거나 놓거나 붙여넣은 파일을 메시지에 담지 않고 앱에 넘긴다 */
  onFiles?: (files: readonly File[]) => void;
}

/** 파일을 앱이 맡을 때의 붙이기 단추 */
function FileButton({ onFiles }: { onFiles: (files: readonly File[]) => void }) {
  const m = useMessages();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <IconButton label={m.attach} icon={Paperclip} onClick={() => input.current?.click()} />
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={m.attach}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // 같은 파일을 다시 골라도 알 수 있게 비운다
          event.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}

function Box({ onFiles, children }: Pick<ComposerProps, 'onFiles'> & { children: ReactNode }) {
  if (!onFiles) return <ComposerPrimitive.AttachmentDropzone className="agent-composer">{children}</ComposerPrimitive.AttachmentDropzone>;
  const take = (event: { preventDefault(): void }, files: FileList | undefined) => {
    if (!files?.length) return;
    event.preventDefault();
    onFiles([...files]);
  };
  return (
    <div
      className="agent-composer"
      onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
      onDrop={(event) => take(event, event.dataTransfer.files)}
      onPaste={(event) => take(event, event.clipboardData.files)}
    >
      {children}
    </div>
  );
}

export function Composer({ placeholder, commands = NOTHING, mentions = NOTHING, onMention, top, tools, rightTools, onFiles }: ComposerProps) {
  const m = useMessages();
  const running = useConversationState().phase !== 'idle';
  return (
    <Triggers commands={commands} mentions={mentions} onMention={onMention}>
      <Queue />
      <ComposerPrimitive.Root>
        <Box onFiles={onFiles}>
          {top}
          <ComposerPrimitive.Quote className="agent-composer-quote">
            <ComposerPrimitive.QuoteText className="agent-quote" />
            <ComposerPrimitive.QuoteDismiss asChild><IconButton label={m.removeQuote} icon={X} /></ComposerPrimitive.QuoteDismiss>
          </ComposerPrimitive.Quote>
          <ComposerAttachments />
          <ComposerPrimitive.Input className="agent-input" aria-label={m.inputLabel} placeholder={placeholder ?? m.inputPlaceholder} rows={1} />
          <div className="agent-row">
            {onFiles ? <FileButton onFiles={onFiles} /> : <ComposerPrimitive.AddAttachment asChild><IconButton label={m.attach} icon={Paperclip} /></ComposerPrimitive.AddAttachment>}
            {tools}
            <AuiIf condition={(s) => s.thread.capabilities.dictation && !s.composer.dictation}>
              <ComposerPrimitive.Dictate asChild><IconButton label={m.dictate} icon={Mic} /></ComposerPrimitive.Dictate>
            </AuiIf>
            <AuiIf condition={(s) => !!s.composer.dictation}>
              <ComposerPrimitive.StopDictation asChild><IconButton label={m.stopDictating} icon={MicOff} variant="danger" /></ComposerPrimitive.StopDictation>
            </AuiIf>
            <span className="agent-spacer" />
            {rightTools}
            {running && <ComposerPrimitive.Cancel asChild><IconButton label={m.stop} icon={Square} variant="outline" /></ComposerPrimitive.Cancel>}
            <ComposerPrimitive.Send asChild>
              <IconButton label={running ? m.addToQueue : m.send} icon={running ? ListPlus : ArrowUp} variant={running ? 'outline' : 'primary'} />
            </ComposerPrimitive.Send>
          </div>
        </Box>
      </ComposerPrimitive.Root>
    </Triggers>
  );
}
