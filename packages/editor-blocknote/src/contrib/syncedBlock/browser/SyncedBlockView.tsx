import { getNodeById } from '@blocknote/core';
import { useEditorState } from '@blocknote/react';
import { useEffect, useRef, useState } from 'react';
import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { EditorView } from '../../../browser/EditorView';
import { message } from '../../../browser/messages';
import { SyncedToolbar } from './SyncedToolbar';
import { DocumentName } from '../../../browser/DocumentName';
import { useDocumentSection } from '../../../browser/useDocumentSection';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { replaceSyncedSource } from '../../../common/markdown/section';
import { selectedSourceId, syncedBlockConfig, syncedSourceConfig } from '../common/SyncedBlock';
import { copyReference } from './copyReference';
import './syncedBlockView.css';

/** 고치기를 멈추고 이만큼 지나면 원본에 저장한다 */
const SAVE_DELAY = 400;

/** 원본. 넣은 쪽과 같은 모양이고, 오른쪽 위의 도구가 어디에 이어져 있는지 알린다 */
function SyncedSourceView({ block, editor, slotRef }: BlockViewProps<typeof syncedSourceConfig>) {
  const { services } = editor;
  const { sourceId } = block.props;
  const isActive = useEditorState({
    editor,
    selector: () => {
      const { from, to } = editor.state.selection;
      const found = getNodeById(block.id, editor.state.doc);
      return found !== undefined && from > found.posBeforeNode && to < found.posBeforeNode + found.node.nodeSize;
    },
  });
  return (
    <div className="dd-synced dd-synced-source" data-active={isActive || undefined}>
      <SyncedToolbar editor={editor} location={{ target: services.currentDocument ?? '', block: sourceId }} isOriginal isActive={isActive} onRelease={() => editor.commands.unwrapSyncedSource(sourceId)} onRemove={() => editor.removeBlocks([block.id])} />
      <div ref={slotRef} />
    </div>
  );
}

function SyncedBlockView({ block, editor }: BlockViewProps<typeof syncedBlockConfig>) {
  const location = block.props;
  const { services, nested } = editor;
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

  /** 보이는 글을 이 문서의 글로 바꾼다. 원본은 그대로다 */
  const release = () => {
    const found = getNodeById(block.id, editor.state.doc);
    const markdown = edited.current ?? shown;
    flush();
    if (found && markdown) editor.commands.replaceMarkdown({ at: { from: found.posBeforeNode, to: found.posBeforeNode + found.node.nodeSize }, markdown });
  };

  // 문서 이름이 비면 어디에 저장할지 몰라서 보기만 한다
  const editable = editor.isEditable && Boolean(location.target && services.writeDocument);
  return (
    <div className="dd-synced dd-synced-block">
      <SyncedToolbar editor={editor} location={location} onRelease={shown ? release : undefined} onRemove={() => editor.removeBlocks([block.id])} />
      {failed && <p role="alert">{message(services, 'embed.failed')}</p>}
      {shown === undefined && <p>{message(services, 'embed.loading')}</p>}
      {shown === null && <p>{message(services, 'embed.missing')}</p>}
      {shown && nested && <EditorView key={shown} markdown={shown} extensions={nested} editable={editable} onChange={onChange} />}
    </div>
  );
}

export const syncedSourceWithView = blockWithView(syncedSourceConfig, {}, SyncedSourceView);
export const syncedBlockWithView = blockWithView(syncedBlockConfig, { toExternalHTML: DocumentName }, SyncedBlockView);

/** 고른 블록을 원본으로 감싸고 그 이름을 돌려준다. 이미 원본이면 그대로 둔다 */
export function wrapSelected(editor: DocumentEditor): string {
  const existing = selectedSourceId(editor.state.selection);
  if (existing !== null) return existing;
  const id = Math.random().toString(36).slice(2, 8);
  editor.commands.wrapInSyncedSource(id);
  return id;
}

/** 고른 블록을 원본으로 감싸고 그 원본을 가리키는 동기화 블록을 복사한다. 다른 문서에 붙여 넣으면 된다 */
export function copySyncedBlock(editor: DocumentEditor): void {
  void copyReference(editor, { target: editor.services.currentDocument ?? '', block: wrapSelected(editor) });
}
