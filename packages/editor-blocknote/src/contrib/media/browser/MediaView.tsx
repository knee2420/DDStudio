import { ResizableFileBlockWrapper, useResolveUrl } from '@blocknote/react';
import { getEmbedUrlFromYoutubeUrl, isValidYoutubeUrl } from '@tiptap/extension-youtube';
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react';
import { AddressButton, AddressHtml } from '../../../browser/AddressButton';
import { blockWithView, updateProps, type BlockViewProps } from '../../../browser/blockView';
import { OnDemandFrame } from '../../../browser/OnDemandFrame';
import { addressRules } from '../../../common/blockSpec';
import type { DocumentEditor } from '../../../common/DocumentEditor';
import { pdfConfig, pdfRules, youtubeConfig } from '../common/Media';
import '../../../browser/media.css';

const MIN_PDF_HEIGHT = 180;
const MAX_PDF_HEIGHT = 1200;
const DEFAULT_PDF_HEIGHT = 480;
const clampPdfHeight = (height: number) => Math.round(Math.min(MAX_PDF_HEIGHT, Math.max(MIN_PDF_HEIGHT, height)));

/** PDF. 버튼과 너비 조절은 BlockNote의 파일 블록이 하고, 본문과 높이 조절은 앱의 renderPdf가 있으면 그것을 쓴다 */
function PdfView({ block, editor }: BlockViewProps<typeof pdfConfig>) {
  const wrapper = { block, editor } as unknown as Parameters<typeof ResizableFileBlockWrapper>[0];
  return (
    <ResizableFileBlockWrapper {...wrapper}>
      <PdfPreview editor={editor} {...block.props} onHeight={(height) => updateProps(editor, block.id, { height })} />
    </ResizableFileBlockWrapper>
  );
}

function PdfPreview({
  editor,
  url,
  page,
  height,
  onHeight,
}: {
  editor: DocumentEditor;
  url: string;
  page?: number;
  height?: number;
  onHeight: (height: number) => void;
}) {
  const { downloadUrl } = useResolveUrl(url);
  const frameRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [draftHeight, setDraftHeight] = useState<number | undefined>(height);
  const cleanupRef = useRef<(() => void) | null>(null);
  const commit = useRef(onHeight);
  commit.current = onHeight;

  useEffect(() => () => cleanupRef.current?.(), []);

  const startResize = (edge: 'top' | 'bottom') => (event: ReactMouseEvent | ReactTouchEvent) => {
    event.preventDefault();
    event.stopPropagation();
    cleanupRef.current?.();
    const startY = 'touches' in event ? event.touches[0]!.clientY : event.clientY;
    const box = frameRef.current?.querySelector('.app-embed-pdf, .dd-pdf') ?? frameRef.current;
    const startHeight = box?.getBoundingClientRect().height || height || DEFAULT_PDF_HEIGHT;
    let currentHeight = clampPdfHeight(startHeight);
    setDraftHeight(currentHeight);
    setDragging(true);

    const onMove = (moveEvent: MouseEvent | TouchEvent) => {
      const clientY = 'touches' in moveEvent ? moveEvent.touches[0]!.clientY : moveEvent.clientY;
      const delta = edge === 'bottom' ? clientY - startY : startY - clientY;
      currentHeight = clampPdfHeight(startHeight + delta);
      setDraftHeight(currentHeight);
    };
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchend', onEnd);
      cleanupRef.current = null;
    };
    const onEnd = () => {
      cleanup();
      setDragging(false);
      commit.current(currentHeight);
    };
    cleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchend', onEnd);
  };

  const shownHeight = dragging ? draftHeight : height;
  const own = editor.services.renderPdf?.({ url, page, height: shownHeight }) as ReactNode;
  return (
    <div ref={frameRef} className="dd-pdf-frame" contentEditable={false} data-resizing={dragging ? 'true' : undefined}>
      {own ? (
        <div
          className="dd-pdf-host"
          // 뷰어의 칸과 버튼은 편집기가 가로채지 않게 한다. 빈 바탕을 누르면 블록이 골라진다
          onMouseDown={(event) => (event.target as Element).closest('input, button, select, textarea, a, [role="button"]') && event.stopPropagation()}
          onKeyDown={(event) => (event.target as Element).matches('input, textarea, select') && event.stopPropagation()}
        >
          {own}
        </div>
      ) : (
        <iframe className="dd-pdf" style={shownHeight ? { height: shownHeight } : undefined} src={downloadUrl} title={url} />
      )}
      {editor.isEditable && (
        <>
          <div aria-hidden="true" className="dd-pdf-resize-handle" data-edge="top" onMouseDown={startResize('top')} onTouchStart={startResize('top')} />
          <div aria-hidden="true" className="dd-pdf-resize-handle" data-edge="bottom" onMouseDown={startResize('bottom')} onTouchStart={startResize('bottom')} />
          {dragging && <div className="dd-pdf-resize-shield" />}
        </>
      )}
    </div>
  );
}

/** YouTube 재생 화면. 보는 주소를 재생 화면의 주소로 바꾼다 (Tiptap의 YouTube) */
function YoutubeView({ block, editor }: BlockViewProps<typeof youtubeConfig>) {
  const { url, start } = block.props;
  if (!url) return <AddressButton block={block} editor={editor} />;
  return <OnDemandFrame src={getEmbedUrlFromYoutubeUrl({ url, startAt: start }) ?? undefined} address={url} openLabel="embed.play" services={editor.services} allowFullScreen />;
}

export const pdfWithView = blockWithView(pdfConfig, { ...pdfRules, toExternalHTML: AddressHtml }, PdfView);
export const youtubeWithView = blockWithView(youtubeConfig, { ...addressRules, toExternalHTML: AddressHtml }, YoutubeView);

export const setYoutubeAddress = (editor: DocumentEditor, id: string, url: string) => void (isValidYoutubeUrl(url) && updateProps(editor, id, { url }));
