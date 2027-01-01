import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { EditorView } from '../../../browser/EditorView';
import { useDocumentSection } from '../../../browser/useDocumentSection';
import { linkText, type DocumentLink } from '../../../common/documentLink';
import { message } from '../../../browser/messages';
import { servicesOf } from '../../../common/services';
import { DocumentEmbed } from '../common/DocumentEmbed';

function DocumentEmbedView({ node, editor }: NodeViewProps) {
  const location = node.attrs as DocumentLink;
  const services = servicesOf(editor);
  const { nested } = editor.storage.services;
  const markdown = useDocumentSection(editor, location);

  return (
    <NodeViewWrapper className="dd-document-embed">
      <div className="dd-controls dd-document-embed-head" data-drag-handle>
        <Pressable title={message(services, 'embed.open')} onClick={() => services.openDocument?.(location)}>
          {linkText(location)}
        </Pressable>
      </div>
      {markdown === undefined && <p>{message(services, 'embed.loading')}</p>}
      {markdown === null && <p>{message(services, 'embed.missing')}</p>}
      {/* 서로를 넣은 문서가 끝없이 열리지 않게, 깊어지면 이름만 보여 준다 */}
      {markdown && nested && <EditorView key={markdown} markdown={markdown} extensions={nested} editable={false} />}
    </NodeViewWrapper>
  );
}

export const DocumentEmbedWithView = DocumentEmbed.extend({ addNodeView: () => ReactNodeViewRenderer(DocumentEmbedView) });
