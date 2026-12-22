import { ResizableFileBlockWrapper, useResolveUrl } from '@blocknote/react';
import { getEmbedUrlFromYoutubeUrl, isValidYoutubeUrl } from '@tiptap/extension-youtube';
import { AddressButton, AddressHtml } from '../../../browser/AddressButton';
import { blockWithView, updateProps, type BlockViewProps } from '../../../browser/blockView';
import { addressRules } from '../../../common/blockSpec';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { pdfConfig, pdfRules, youtubeConfig } from '../common/Media';
import '../../../browser/media.css';

/** PDF. 버튼, 너비 조절, 캡션은 BlockNote의 파일 블록이 한다 */
function PdfView({ block, editor }: BlockViewProps<typeof pdfConfig>) {
  const wrapper = { block, editor } as unknown as Parameters<typeof ResizableFileBlockWrapper>[0];
  return (
    <ResizableFileBlockWrapper {...wrapper}>
      <PdfPreview url={block.props.url} />
    </ResizableFileBlockWrapper>
  );
}

function PdfPreview({ url }: { url: string }) {
  const { downloadUrl } = useResolveUrl(url);
  return <iframe className="dd-pdf" src={downloadUrl} title={url} />;
}

/** YouTube 재생 화면. 보는 주소를 재생 화면의 주소로 바꾼다 (Tiptap의 YouTube) */
function YoutubeView({ block, editor }: BlockViewProps<typeof youtubeConfig>) {
  const { url, start } = block.props;
  if (!url) return <AddressButton block={block} editor={editor} />;
  return (
    <div className="dd-media">
      <iframe src={getEmbedUrlFromYoutubeUrl({ url, startAt: start }) ?? undefined} title={url} allowFullScreen />
      <div className="dd-media-name">{url}</div>
    </div>
  );
}

export const pdfWithView = blockWithView(pdfConfig, { ...pdfRules, toExternalHTML: AddressHtml }, PdfView);
export const youtubeWithView = blockWithView(youtubeConfig, { ...addressRules, toExternalHTML: AddressHtml }, YoutubeView);

export const setYoutubeAddress = (editor: DocumentEditor, id: string, url: string) => void (isValidYoutubeUrl(url) && updateProps(editor, id, { url }));
