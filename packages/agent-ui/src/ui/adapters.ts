import type { AppendMessage, AttachmentAdapter, CompleteAttachment, DictationAdapter, PendingAttachment, QuoteInfo } from '@assistant-ui/react';
import type { ChatAttachment, Draft } from '../headless/types';

/** 말을 글로 바꾸는 방법. 어떤 엔진을 쓸지는 앱이 정한다 */
export interface Dictation {
  listen(on: {
    /** 확정되지 않은 글(isFinal=false)은 다음 글로 바뀐다 */
    text(transcript: string, isFinal: boolean): void;
    /** 스스로 끝났을 때 */
    end(): void;
  }): { stop(): void };
}

export function toDictationAdapter(dictation: Dictation): DictationAdapter {
  return {
    listen() {
      const onText = new Set<(result: DictationAdapter.Result) => void>();
      const session: DictationAdapter.Session = {
        status: { type: 'running' },
        stop: async () => finish('stopped'),
        cancel: () => finish('cancelled'),
        onSpeechStart: () => () => {},
        onSpeechEnd: () => () => {},
        onSpeech(callback) {
          onText.add(callback);
          return () => void onText.delete(callback);
        },
      };
      const finish = (reason: 'stopped' | 'cancelled') => {
        if (session.status.type === 'ended') return;
        session.status = { type: 'ended', reason };
        source.stop();
      };
      const source = dictation.listen({
        text: (transcript, isFinal) => onText.forEach((callback) => callback({ transcript, isFinal })),
        end: () => void (session.status = { type: 'ended', reason: 'stopped' }),
      });
      return session;
    },
  };
}

function readDataUrl(file: File, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    signal?.addEventListener('abort', () => reader.abort());
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.onabort = () => reject(new Error('취소됨'));
    reader.readAsDataURL(file);
  });
}

const kindOf = (mimeType: string) => (mimeType.startsWith('image/') ? 'image' : 'file');

/** 어떤 파일이든 받는다. 너무 크면 이유를 붙여 두고, 뺄 때까지 보내지 않는다 */
export function createAttachmentAdapter(maxBytes: number, tooLarge: string): AttachmentAdapter {
  return {
    accept: '*',
    async add({ file }): Promise<PendingAttachment> {
      const contentType = file.type || 'application/octet-stream';
      return {
        id: crypto.randomUUID(),
        type: kindOf(contentType),
        name: file.name,
        contentType,
        file,
        status: file.size > maxBytes ? { type: 'incomplete', reason: 'error', message: tooLarge } : { type: 'requires-action', reason: 'composer-send' },
      };
    },
    async send(attachment, options) {
      // 여기서 막으면 쓴 글과 파일이 입력창에 그대로 남는다
      if (attachment.file.size > maxBytes) throw new Error(tooLarge);
      return fromChatAttachment({
        id: attachment.id,
        name: attachment.name,
        mimeType: attachment.contentType ?? 'application/octet-stream',
        dataUrl: await readDataUrl(attachment.file, options?.signal),
      });
    },
    async remove() {},
  };
}

export const fromChatAttachment = ({ id, name, mimeType, dataUrl }: ChatAttachment): CompleteAttachment => ({
  id,
  name,
  type: kindOf(mimeType),
  contentType: mimeType,
  status: { type: 'complete' },
  content: [{ type: 'file', filename: name, mimeType, data: dataUrl }],
});

/** 입력창이 만든 메시지에서 우리가 쓰는 것만 꺼낸다 */
export function toDraft(message: AppendMessage): Draft {
  const quote = message.metadata.custom.quote as QuoteInfo | undefined;
  return {
    text: message.content.map((part) => (part.type === 'text' ? part.text : '')).join(''),
    attachments: (message.attachments ?? []).flatMap(({ id, name, contentType, content }) => {
      const file = content?.find((part) => part.type === 'file');
      return file ? [{ id, name, mimeType: contentType ?? file.mimeType, dataUrl: file.data }] : [];
    }),
    ...(quote && { quote: { messageId: quote.messageId, text: quote.text } }),
  };
}
