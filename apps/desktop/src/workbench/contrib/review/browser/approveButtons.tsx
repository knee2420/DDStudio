import { IconButton } from 'design-kit/core/inputs/button';
import { Icon } from '../../../browser/icons';

interface ApproveButtonsProps {
  approveLabel?: string;
  rejectLabel?: string;
  /** 승인 단추의 말풍선. 왜 고쳤는지 */
  reason?: string;
  onApprove: () => void;
  onReject: () => void;
}

/** 고친 곳 하나의 승인·거절. 목록과 본문 옆이 함께 쓴다 */
export function ApproveButtons({ approveLabel = '승인', rejectLabel = '거절', reason, onApprove, onReject }: ApproveButtonsProps) {
  return (
    <>
      <IconButton size="xs" className="app-approve" label={approveLabel} title={reason ? `승인 · ${reason}` : undefined} onClick={onApprove}><Icon name="check" size={13} /></IconButton>
      <IconButton size="xs" className="app-reject" label={rejectLabel} onClick={onReject}><Icon name="close" size={13} /></IconButton>
    </>
  );
}
