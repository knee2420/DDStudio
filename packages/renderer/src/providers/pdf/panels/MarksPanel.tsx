import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { AlertDialog } from 'design-kit/core/overlays/alert-dialog';
import { useState } from 'react';
import type { Mark } from '../../../contract/pdf';
import { useMessages } from '../../../parts/messages';
import { useCommand, type Run } from '../useSession';

function TextForm({ label, initial = '', action, onSubmit }: { label: string; initial?: string; action: string; onSubmit: (text: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <form className="renderer-panel-tools" onSubmit={(event) => { event.preventDefault(); onSubmit(text); setText(initial && text); }}>
      <Input size="sm" aria-label={label} placeholder={label} value={text} onValueChange={setText} />
      <Button type="submit" size="sm" disabled={text === initial}>{action}</Button>
    </form>
  );
}

function MarkCard({ mark, active, editable, show, run }: { mark: Mark; active: boolean; editable?: boolean; show: () => void; run: Run }) {
  const m = useMessages();
  const waiting = mark.agent !== null && mark.status === 'open' && mark.kind !== 'redaction';
  return (
    <li className="renderer-mark" data-active={active}>
      <Pressable className="renderer-row" aria-current={active ? 'true' : undefined} onClick={show}>
        <span className="renderer-swatch" style={{ background: mark.color ?? undefined }} aria-hidden />
        <span>
          <strong>{m[`kind_${mark.kind}`]}</strong> {mark.text}
          <em>{mark.agent ?? mark.author}{mark.status !== 'open' && ` · ${m[`status_${mark.status}`]}`}</em>
        </span>
        <small>{mark.page}</small>
      </Pressable>
      {mark.replies.map((reply) => <p key={reply.id} className="renderer-reply"><strong>{reply.author ?? m.unknownAuthor}</strong> {reply.text}</p>)}
      {editable && waiting && (
        <div className="renderer-panel-tools">
          <Badge variant="accent">{m.agentMark}</Badge>
          <Button size="sm" variant="primary" onClick={() => void run('reviewMark', { id: mark.id, status: 'accepted' })}>{m.accept}</Button>
          <Button size="sm" onClick={() => void run('removeMarks', { ids: [mark.id] })}>{m.reject}</Button>
        </div>
      )}
      {editable && active && (
        <>
          <TextForm key={mark.text} label={m.memo} initial={mark.text} action={m.saveMemo} onSubmit={(text) => void run('updateMark', { id: mark.id, text })} />
          <TextForm label={m.reply} action={m.reply} onSubmit={(text) => void run('replyMark', { id: mark.id, text })} />
          <Button size="sm" variant="ghost" onClick={() => void run('removeMarks', { ids: [mark.id] })}>{m.remove}</Button>
        </>
      )}
    </li>
  );
}

export function MarksPanel({ active, show, run, editable }: { active: string | null; show: (mark: Mark) => void; run: Run; editable?: boolean }) {
  const m = useMessages();
  const marks = useCommand('listMarks')?.marks;
  if (!marks) return null;
  const redactions = marks.filter((mark) => mark.kind === 'redaction');
  return (
    <>
      {editable && redactions.length > 0 && (
        <div className="renderer-panel-tools">
          <small>{m.redactionWaiting} {redactions.length}</small>
          <AlertDialog.Root>
            <AlertDialog.Trigger render={<Button size="sm" variant="danger">{m.applyRedactions}</Button>} />
            <AlertDialog.Portal>
              <AlertDialog.Backdrop />
              <AlertDialog.Viewport>
                <AlertDialog.Popup>
                  <AlertDialog.Title>{m.applyRedactionsTitle}</AlertDialog.Title>
                  <AlertDialog.Description>{m.applyRedactionsDetail}</AlertDialog.Description>
                  <AlertDialog.Footer>
                    <AlertDialog.Close render={<Button variant="outline">{m.cancel}</Button>} />
                    <AlertDialog.Close render={<Button variant="danger" onClick={() => void run('applyRedactions', {})}>{m.applyRedactionsConfirm}</Button>} />
                  </AlertDialog.Footer>
                </AlertDialog.Popup>
              </AlertDialog.Viewport>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        </div>
      )}
      {marks.length === 0 && <p className="renderer-empty">{m.noMarks}</p>}
      <ul className="renderer-list">
        {marks.map((mark) => <MarkCard key={mark.id} mark={mark} active={mark.id === active} editable={editable} show={() => show(mark)} run={run} />)}
      </ul>
    </>
  );
}
