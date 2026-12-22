import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { EditorView } from '../../../browser/EditorView';
import { message } from '../../../browser/messages';
import { DocumentName } from '../../../browser/DocumentName';
import { useDocumentSection } from '../../../browser/useDocumentSection';
import { linkText } from '../../../common/documentLink';
import { documentEmbedConfig } from '../common/DocumentEmbed';

function DocumentEmbedView({ block, editor }: BlockViewProps<typeof documentEmbedConfig>) {
  const location = block.props;
  const { services, nested } = editor;
  const markdown = useDocumentSection(editor, location);

  return (
    <div className="dd-document-embed">
      <div className="dd-controls dd-document-embed-head">
        <button type="button" title={message(services, 'embed.open')} onClick={() => services.openDocument?.(location)}>
          {linkText(location)}
        </button>
      </div>
      {markdown === undefined && <p>{message(services, 'embed.loading')}</p>}
      {markdown === null && <p>{message(services, 'embed.missing')}</p>}
      {/* 서로를 넣은 문서가 끝없이 열리지 않게, 깊어지면 이름만 보여 준다 */}
      {markdown && nested && <EditorView key={markdown} markdown={markdown} extensions={nested} editable={false} />}
    </div>
  );
}

export const documentEmbedWithView = blockWithView(documentEmbedConfig, { toExternalHTML: DocumentName }, DocumentEmbedView);
