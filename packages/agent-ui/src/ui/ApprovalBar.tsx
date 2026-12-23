import { Button } from 'design-kit/core/inputs/button';
import './agentUi.css';
import { useConversation, useConversationState } from './context';
import { useMessages } from './messages';

/** 승인을 기다릴 때만 보인다 */
export function ApprovalBar() {
  const m = useMessages();
  const { approve, reject } = useConversation();
  const { approval } = useConversationState();
  if (!approval) return null;
  return (
    <div className="agent-approval" role="alertdialog" aria-label={m.approvalTitle}>
      <strong>{m.approvalTitle}</strong>
      <code className="agent-approval-input">
        {approval.toolName} {JSON.stringify(approval.input)}
      </code>
      <div className="agent-approval-actions">
        <Button size="sm" variant="primary" onClick={approve}>{m.allowOnce}</Button>
        <Button size="sm" variant="outline" onClick={reject}>{m.reject}</Button>
      </div>
    </div>
  );
}
