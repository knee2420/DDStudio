import { AuiIf, ThreadListItemPrimitive, ThreadListPrimitive, useAuiState } from '@assistant-ui/react';
import { Badge } from 'design-kit/core/display/badge';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react';
import { useContext, useState } from 'react';
import './agentUi.css';
import { ConversationListContext } from './context';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

function DeleteButton({ onConfirm }: { onConfirm: () => void }) {
  const m = useMessages();
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger render={<IconButton label={m.delete} icon={Trash2} />} />
      <AlertDialog.Portal>
        <AlertDialog.Backdrop />
        <AlertDialog.Viewport>
          <AlertDialog.Popup>
            <AlertDialog.Title>{m.deleteTitle}</AlertDialog.Title>
            <AlertDialog.Description>{m.deleteWarning}</AlertDialog.Description>
            <AlertDialog.Footer>
              <AlertDialog.Close render={<Button variant="outline">{m.cancel}</Button>} />
              <AlertDialog.Close render={<Button variant="danger" onClick={onConfirm}>{m.delete}</Button>} />
            </AlertDialog.Footer>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function RenameInput({ title, onDone }: { title: string; onDone: (title?: string) => void }) {
  const m = useMessages();
  const [value, setValue] = useState(title);
  return (
    <Input
      size="sm"
      autoFocus
      aria-label={m.rename}
      value={value}
      onValueChange={setValue}
      onBlur={() => onDone(value)}
      onKeyDown={(event) => {
        // 한글을 조합하는 중의 엔터는 글자를 확정하는 키다
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') onDone(value);
        if (event.key === 'Escape') onDone();
      }}
    />
  );
}

function Item() {
  const m = useMessages();
  const list = useContext(ConversationListContext)!;
  const { id, title, status, custom } = useAuiState((s) => s.threadListItem);
  const [renaming, setRenaming] = useState(false);
  if (renaming) {
    return (
      <RenameInput
        title={title ?? ''}
        onDone={(next) => {
          setRenaming(false);
          if (next) list.rename(id, next);
        }}
      />
    );
  }
  return (
    <ThreadListItemPrimitive.Root className="agent-list-item">
      <ThreadListItemPrimitive.Trigger className="agent-list-trigger">
        <span className="agent-list-title"><ThreadListItemPrimitive.Title fallback={m.newConversation} /></span>
        {custom?.phase === 'running' && <Spinner size="sm" label={m.toolRunning} />}
        {custom?.phase === 'awaiting-approval' && <Badge variant="warning">{m.waitingApproval}</Badge>}
      </ThreadListItemPrimitive.Trigger>
      <span className="agent-list-actions">
        {status === 'archived' ? (
          <ThreadListItemPrimitive.Unarchive asChild><IconButton label={m.unarchive} icon={ArchiveRestore} /></ThreadListItemPrimitive.Unarchive>
        ) : (
          <>
            <IconButton label={m.rename} icon={Pencil} onClick={() => setRenaming(true)} />
            <ThreadListItemPrimitive.Archive asChild><IconButton label={m.archive} icon={Archive} /></ThreadListItemPrimitive.Archive>
          </>
        )}
        <DeleteButton onConfirm={() => list.remove(id)} />
      </span>
    </ThreadListItemPrimitive.Root>
  );
}

/** 여러 대화를 오간다. AgentUiProvider에 createConversationList를 넘겼을 때만 보인다 */
export function ConversationListPanel() {
  const m = useMessages();
  if (!useContext(ConversationListContext)) return null;
  return (
    <ThreadListPrimitive.Root className="agent-list" role="navigation" aria-label={m.conversations}>
      <ThreadListPrimitive.New asChild>
        <Button size="sm" variant="outline"><Plus size={14} aria-hidden />{m.newConversation}</Button>
      </ThreadListPrimitive.New>
      <ThreadListPrimitive.Items>{() => <Item />}</ThreadListPrimitive.Items>
      <AuiIf condition={(s) => s.threads.archivedThreadIds.length > 0}>
        <details>
          <summary className="agent-note">{m.archived}</summary>
          <ThreadListPrimitive.Items archived>{() => <Item />}</ThreadListPrimitive.Items>
        </details>
      </AuiIf>
    </ThreadListPrimitive.Root>
  );
}
