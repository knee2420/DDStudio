import type { Editor } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEffect, useRef, useState } from 'react';
import { EditorView } from '../../../browser/EditorView';
import { useDocumentSection } from '../../../browser/useDocumentSection';
import { linkText } from '../../../common/documentLink';
import { replaceSyncedSource } from '../../../common/markdown/section';
import { message } from '../../../browser/messages';
import { servicesOf, type DocumentLocation } from '../../../common/services';
import { selectedSourceId, SyncedBlock } from '../common/SyncedBlock';
import './syncedBlockView.css';

/** 고치기를 멈추고 이만큼 지나면 원본에 저장한다 */
const SAVE_DELAY = 400;

function SyncedBlockView({ node, editor }: NodeViewProps) {
  const location = node.attrs as DocumentLocation & { block: string };
  const services = servicesOf(editor);
  const { nested } = editor.storage.services;
  const source = useDocumentSection(editor, location);
  const [failed, setFailed] = useState(false);
  /** 마지막으로 여기서 고친 내용. 같은 내용이 되돌아오면 편집기를 새로 만들지 않는다 */
  const edited = useRef<string | null>(null);
  const [shown, setShown] = useState(source);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; save: () => void } | null>(null);

  useEffect(() => {
    const mine = source && source.trim() === edited.current?.trim();
    if (!pending.current && !mine) setShown(source);
  }, [source]);
  // 닫을 때 아직 저장하지 않은 것을 저장한다
  useEffect(() => () => flush(), []);

  const flush = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    pending.current.save();
    pending.current = null;
  };
  const save = async (markdown: string) => {
    try {
      const original = await services.readDocument!(location.target);
      const next = original === null ? null : replaceSyncedSource(original, location.block, markdown);
      if (next === null) throw new Error('block not found');
      await services.writeDocument!(location.target, next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  const onChange = (markdown: string) => {
    // 다 지우다가 멈춘 것일 수 있어서 빈 내용은 저장하지 않는다
    if (!markdown.trim()) return;
    edited.current = markdown;
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { timer: setTimeout(flush, SAVE_DELAY), save: () => void save(markdown) };
  };

  // 지금 문서의 블록은 두 곳에서 함께 고칠 수 없어서 보기만 한다
  const editable = editor.isEditable && Boolean(location.target && services.writeDocument);
  return (
    <NodeViewWrapper className="dd-synced-block">
      <div className="dd-controls dd-document-embed-head" data-drag-handle>
        <Pressable title={message(services, 'embed.open')} onClick={() => services.openDocument?.(location)}>
          {linkText(location)}
        </Pressable>
        {failed && <span role="alert">{message(services, 'embed.failed')}</span>}
      </div>
      {shown === undefined && <p>{message(services, 'embed.loading')}</p>}
      {shown === null && <p>{message(services, 'embed.missing')}</p>}
      {shown && nested && <EditorView key={shown} markdown={shown} extensions={nested} editable={editable} onChange={onChange} />}
    </NodeViewWrapper>
  );
}

export const SyncedBlockWithView = SyncedBlock.extend({ addNodeView: () => ReactNodeViewRenderer(SyncedBlockView) });

/** 고른 블록을 원본으로 감싸고 그 원본을 가리키는 동기화 블록을 복사한다. 다른 문서에 붙여 넣으면 된다 */
export function copySyncedBlock(editor: Editor): void {
  let id = selectedSourceId(editor.state.selection);
  if (id === null) {
    id = Math.random().toString(36).slice(2, 8);
    editor.commands.wrapInSyncedSource(id);
  }
  const attrs = { target: servicesOf(editor).currentDocument ?? '', block: id };
  const doc = { type: 'doc', content: [{ type: 'syncedBlock', attrs }] };
  void navigator.clipboard.writeText(editor.markdown!.serialize(doc));
}
