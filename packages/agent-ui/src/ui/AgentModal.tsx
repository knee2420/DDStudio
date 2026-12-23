import { AssistantModalPrimitive } from '@assistant-ui/react';
import { Bot, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import './agentUi.css';
import { AgentThread } from './AgentThread';
import type { ComposerProps } from './Composer';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

/** 구석의 단추를 누르면 뜨는 대화창. 가장 가까운 position: relative 상자의 오른쪽 아래에 붙는다 */
export function AgentModal(props: ComposerProps) {
  const m = useMessages();
  const [open, setOpen] = useState(false);
  return (
    <AssistantModalPrimitive.Root open={open} onOpenChange={setOpen}>
      <AssistantModalPrimitive.Anchor className="agent-modal-anchor">
        <AssistantModalPrimitive.Trigger asChild>
          <IconButton className="agent-modal-button" label={open ? m.closeAssistant : m.openAssistant} icon={open ? ChevronDown : Bot} variant="primary" />
        </AssistantModalPrimitive.Trigger>
      </AssistantModalPrimitive.Anchor>
      <AssistantModalPrimitive.Content className="agent-modal" side="top" align="end" sideOffset={12} aria-label={m.thread}>
        <AgentThread {...props} />
      </AssistantModalPrimitive.Content>
    </AssistantModalPrimitive.Root>
  );
}
