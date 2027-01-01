import { completeMention, matchMentions } from 'comment';
import type { CommentMaterial } from 'contracts';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Textarea } from 'design-kit/core/inputs/textarea';
import { useRef, useState } from 'react';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { AttachMenu, materialDrop, MaterialList, useMentions, withMaterials } from '../../../browser/materials';
import { MANAGERS } from '../common/managers';

export interface Written {
  text: string;
  attached: readonly CommentMaterial[];
}

/** 댓글과 답을 쓰는 칸. `@`를 치면 매니저와 작업 폴더의 자료가 나온다. 자료는 파일 목록에서 끌어다 놓아도 된다 */
export function Composer({ label, submitLabel, autoFocus = false, onContinue, onSubmit }: { label: string; submitLabel: string; autoFocus?: boolean; /** 있으면 `@이어쓰기`로 본문에 바로 제안을 띄운다 */ onContinue?: (written: Written) => void; onSubmit: (written: Written) => Promise<unknown> }) {
  const notifications = useService(INotificationService);
  const area = useRef<HTMLTextAreaElement>(null);
  const [attached, setAttached] = useState<readonly CommentMaterial[]>([]);
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [isSending, setIsSending] = useState(false);
  const attach = (added: readonly CommentMaterial[]) => setAttached((before) => withMaterials(before, ...added));
  const mentions = useMentions({
    area,
    onAttach: (material) => attach([material]),
    more: (query, { text, cursor, rest }, place) => [
      ...(onContinue && '이어쓰기'.startsWith(query) ? [{ key: 'continue', name: '이어쓰기', detail: '적은 메모로 본문에 회색 제안을 띄웁니다', icon: 'sparkles', pick: () => onContinue({ text: rest.text.trim(), attached }) }] : []),
      ...matchMentions(query, MANAGERS).map((manager) => ({ key: manager.id, name: manager.name, detail: manager.detail, icon: 'bot', pick: () => place(completeMention(text, cursor, manager.name)) })),
    ],
  });
  const { text } = mentions;
  const submit = async () => {
    if (text.trim() === '' || isSending) return;
    setIsSending(true);
    try {
      await onSubmit({ text, attached });
      mentions.clear();
      setAttached([]);
    } catch (error) {
      notifications.error(error);
    } finally {
      setIsSending(false);
    }
  };
  return (
    <form className="app-comment-composer" onSubmit={(event) => { event.preventDefault(); void submit(); }} {...materialDrop(attach)}>
      {mentions.menu}
      <Textarea
        size="sm"
        ref={area}
        autoFocus={autoFocus}
        rows={2}
        aria-label={label}
        placeholder={`${label} (@로 매니저 · 자료)`}
        {...mentions.field}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || mentions.onKey(event)) return;
          if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit(); }
        }}
      />
      <MaterialList materials={attached} view={view} onRemove={(index) => setAttached(attached.filter((_, at) => at !== index))} />
      <footer>
        <span>
          <Button size="xs" variant="ghost" aria-label="부르기" title="매니저나 자료 부르기 (@)" onClick={mentions.call}>@</Button>
          <AttachMenu onAttach={attach} />
          {attached.length > 0 && <IconButton size="xs" label="자료를 격자로" aria-pressed={view === 'grid'} onClick={() => setView(view === 'grid' ? 'list' : 'grid')}><Icon name="grid" size={12} /></IconButton>}
        </span>
        <Button type="submit" size="xs" variant="primary" disabled={text.trim() === '' || isSending}>{submitLabel}</Button>
      </footer>
    </form>
  );
}
