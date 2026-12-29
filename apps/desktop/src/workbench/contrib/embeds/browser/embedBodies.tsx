import { Spinner } from 'design-kit/core/display/spinner';
import { lazy, Suspense } from 'react';
import { baseName } from '../../../../base/common/path';
import { partOptions, type EmbedProps } from '../../../../editor/browser/embeds';
import { workspaceFileUrl } from '../../../../platform/files/common/files';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { IEditorHost } from '../../../services/editor/browser/editorHostIdentifier';
import { PdfReaderPane } from '../../../services/editor/browser/pdfReaderPane';
import { useTextModel } from '../../../services/textfile/browser/useTextModel';

const OutlineEditor = lazy(() => import('../../../../editor/browser/editors/outlineEditor'));
const MarkdownPreview = lazy(() => import('../../../../editor/browser/editors/markdownPreview'));

/** `240`이나 `640x480` */
function sizeOf(label: string | null): { width?: number; height?: number } {
  const [, width, height] = /^(\d+)(?:x(\d+))?$/.exec(label ?? '') ?? [];
  return { ...(width && { width: Number(width) }), ...(height && { height: Number(height) }) };
}

export const ImageEmbed = ({ uri, label }: EmbedProps) => <img src={workspaceFileUrl(uri)} alt={baseName(uri)} {...sizeOf(label)} />;
export const AudioEmbed = ({ uri }: EmbedProps) => <audio src={workspaceFileUrl(uri)} controls aria-label={baseName(uri)} />;
export const VideoEmbed = ({ uri, label }: EmbedProps) => <video src={workspaceFileUrl(uri)} controls aria-label={baseName(uri)} {...sizeOf(label)} />;

export function PdfEmbed({ uri, part }: EmbedProps) {
  const options = partOptions(part);
  return <PdfReaderPane uri={uri} page={Number(options.get('page')) || 1} height={Number(options.get('height')) || 400} />;
}

const nothing = () => undefined;
/** 여기서 고치면 그 파일에 저장된다. 같은 글을 열어 둔 탭도 함께 바뀐다 */
export function OutlineEmbed({ uri, part, isPreview }: EmbedProps) {
  const model = useTextModel(uri);
  const host = useService(IEditorHost);
  return (
    <div className="app-embed-outline">
      <Suspense fallback={<Spinner label="아웃라인 여는 중" />}>{model && <OutlineEditor model={model} editable={!isPreview} host={host} rootId={part?.replace(/^\^/, '') ?? null} onReady={nothing} onLayout={nothing} />}</Suspense>
    </div>
  );
}

/** 링크에 올렸을 때만 쓴다. 글 안에 넣은 문서는 편집기가 그린다 */
export function MarkdownEmbed({ uri, part }: EmbedProps) {
  const model = useTextModel(uri);
  const host = useService(IEditorHost);
  return <Suspense fallback={<Spinner label="문서 여는 중" />}>{model && <MarkdownPreview key={model.uri} text={model.text} part={part} services={host.services(uri)} />}</Suspense>;
}
