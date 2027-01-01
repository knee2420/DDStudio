import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { blockWithView, type BlockViewProps } from '../../../browser/blockView';
import { EditorView } from '../../../browser/EditorView';
import { message } from '../../../browser/messages';
import { DocumentName } from '../../../browser/DocumentName';
import { useDocumentSection } from '../../../browser/useDocumentSection';
import { OWN_INPUT } from '../../../common/blockHandoff';
import { linkText } from '../../../common/documentLink';
import { documentEmbedConfig } from '../common/DocumentEmbed';

/** 앱이 보여 주는 것(그림, PDF …)이면 앱에 맡기고, 아니면 문서로 읽는다 */
function EmbedView(props: BlockViewProps<typeof documentEmbedConfig>) {
  const { target, heading, label } = props.block.props;
  const { mountEmbed, isMissing, watchDocuments } = props.editor.services;
  const [isGone, setGone] = useState(() => isMissing?.(target) ?? false);
  useEffect(() => {
    const check = () => setGone(isMissing?.(target) ?? false);
    check();
    return watchDocuments?.(check);
  }, [isMissing, watchDocuments, target]);
  const element = useRef<HTMLDivElement>(null);
  const [isMounted, setMounted] = useState(mountEmbed !== undefined);
  useLayoutEffect(() => {
    const unmount = element.current && mountEmbed?.({ target, heading, label }, element.current);
    setMounted(Boolean(unmount));
    return () => unmount?.();
  }, [mountEmbed, target, heading, label, isGone]);
  return (
    <>
      <div ref={element} className="dd-app-embed" hidden={!isMounted} contentEditable={false} />
      {!isMounted && <DocumentEmbedView {...props} />}
    </>
  );
}

function DocumentEmbedView({ block, editor }: BlockViewProps<typeof documentEmbedConfig>) {
  const location = block.props;
  const { services, nested } = editor;
  const markdown = useDocumentSection(editor, location);

  return (
    <div className="dd-document-embed">
      <div className="dd-controls dd-document-embed-head">
        <Pressable title={message(services, 'embed.open')} onClick={() => services.openDocument?.(location)}>
          {linkText(location)}
        </Pressable>
      </div>
      {markdown === undefined && <p>{message(services, 'embed.loading')}</p>}
      {markdown === null && <p>{message(services, 'embed.missing')}</p>}
      {/* 서로를 넣은 문서가 끝없이 열리지 않게, 깊어지면 이름만 보여 준다 */}
      {markdown && nested && (
        <div className="dd-document-embed-body" {...OWN_INPUT}>
          <EditorView key={markdown} markdown={markdown} extensions={nested} editable={false} />
        </div>
      )}
    </div>
  );
}

export const documentEmbedWithView = blockWithView(documentEmbedConfig, { toExternalHTML: DocumentName }, EmbedView);
