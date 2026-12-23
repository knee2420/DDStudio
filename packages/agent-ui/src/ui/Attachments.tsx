import { AttachmentPrimitive, ComposerPrimitive, MessagePrimitive, useAuiState } from '@assistant-ui/react';
import { FileText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from './IconButton';
import { useMessages } from './messages';

/** 보내기 전에는 고른 파일을, 보낸 뒤에는 담아 둔 내용을 보인다 */
function useImageUrl(): string | undefined {
  const file = useAuiState((s) => (s.attachment.type === 'image' ? s.attachment.file : undefined));
  const sent = useAuiState((s) => {
    const part = s.attachment.type === 'image' ? s.attachment.content?.[0] : undefined;
    return part?.type === 'file' ? part.data : undefined;
  });
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview(undefined);
    };
  }, [file]);
  return sent ?? preview;
}

function Attachment({ removable }: { removable?: boolean }) {
  const m = useMessages();
  const url = useImageUrl();
  const error = useAuiState((s) => (s.attachment.status.type === 'incomplete' ? (s.attachment.status.message ?? m.failed) : undefined));
  return (
    <AttachmentPrimitive.Root className="agent-attachment" data-error={error ? '' : undefined}>
      {url ? <img src={url} alt="" /> : <FileText size={15} aria-hidden />}
      <span className="agent-attachment-name"><AttachmentPrimitive.Name /></span>
      {error && <span className="agent-error" role="alert">{error}</span>}
      {removable && <AttachmentPrimitive.Remove asChild><IconButton label={m.removeAttachment} icon={X} /></AttachmentPrimitive.Remove>}
    </AttachmentPrimitive.Root>
  );
}

export const ComposerAttachments = () => (
  <div className="agent-attachments">
    <ComposerPrimitive.Attachments>{() => <Attachment removable />}</ComposerPrimitive.Attachments>
  </div>
);
export const MessageAttachments = () => (
  <div className="agent-attachments">
    <MessagePrimitive.Attachments>{() => <Attachment />}</MessagePrimitive.Attachments>
  </div>
);
