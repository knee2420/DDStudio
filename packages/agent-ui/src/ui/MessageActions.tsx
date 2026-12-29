import { ActionBarPrimitive, AuiIf, BranchPickerPrimitive } from '@assistant-ui/react';
import { Button } from 'design-kit/core/inputs/button';
import { Check, ChevronLeft, ChevronRight, Copy, FileDown, Pencil, RefreshCw, Square, ThumbsDown, ThumbsUp, Volume2 } from 'lucide-react';
import { useContext } from 'react';
import type { ChatMessage } from '../headless/types';
import { SlotsContext } from './context';
import { textOfReply } from './ReplyBlocks';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

function CopyButton() {
  const m = useMessages();
  return (
    <ActionBarPrimitive.Copy asChild>
      <Button size="icon" variant="ghost" aria-label={m.copy} title={m.copy}>
        <AuiIf condition={(s) => s.message.isCopied}><Check size={15} aria-label={m.copied} /></AuiIf>
        <AuiIf condition={(s) => !s.message.isCopied}><Copy size={15} aria-hidden /></AuiIf>
      </Button>
    </ActionBarPrimitive.Copy>
  );
}

function BranchPicker() {
  const m = useMessages();
  return (
    <BranchPickerPrimitive.Root hideWhenSingleBranch className="agent-branches" role="group" aria-label={m.branches}>
      <BranchPickerPrimitive.Previous asChild><IconButton label={m.previousBranch} icon={ChevronLeft} /></BranchPickerPrimitive.Previous>
      <span><BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count /></span>
      <BranchPickerPrimitive.Next asChild><IconButton label={m.nextBranch} icon={ChevronRight} /></BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
}

export function UserActions() {
  const m = useMessages();
  return (
    <div className="agent-actions" data-align="end">
      <BranchPicker />
      <ActionBarPrimitive.Root hideWhenRunning className="agent-action-bar">
        <CopyButton />
        <ActionBarPrimitive.Edit asChild><IconButton label={m.edit} icon={Pencil} /></ActionBarPrimitive.Edit>
      </ActionBarPrimitive.Root>
    </div>
  );
}

export function AssistantActions({ message }: { message: ChatMessage }) {
  const m = useMessages();
  const { renderReplyAction } = useContext(SlotsContext);
  return (
    <div className="agent-actions">
      <BranchPicker />
      <ActionBarPrimitive.Root hideWhenRunning className="agent-action-bar">
        {renderReplyAction?.(message, textOfReply(message))}
        <CopyButton />
        <ActionBarPrimitive.Reload asChild><IconButton label={m.regenerate} icon={RefreshCw} /></ActionBarPrimitive.Reload>
        <AuiIf condition={(s) => s.thread.capabilities.feedback}>
          <ActionBarPrimitive.FeedbackPositive asChild><IconButton className="agent-feedback" label={m.goodAnswer} icon={ThumbsUp} /></ActionBarPrimitive.FeedbackPositive>
          <ActionBarPrimitive.FeedbackNegative asChild><IconButton className="agent-feedback" label={m.badAnswer} icon={ThumbsDown} /></ActionBarPrimitive.FeedbackNegative>
        </AuiIf>
        <AuiIf condition={(s) => s.thread.capabilities.speech && !s.message.speech}>
          <ActionBarPrimitive.Speak asChild><IconButton label={m.speak} icon={Volume2} /></ActionBarPrimitive.Speak>
        </AuiIf>
        <AuiIf condition={(s) => !!s.message.speech}>
          <ActionBarPrimitive.StopSpeaking asChild><IconButton label={m.stopSpeaking} icon={Square} /></ActionBarPrimitive.StopSpeaking>
        </AuiIf>
        <ActionBarPrimitive.ExportMarkdown asChild><IconButton label={m.exportMarkdown} icon={FileDown} /></ActionBarPrimitive.ExportMarkdown>
      </ActionBarPrimitive.Root>
    </div>
  );
}
