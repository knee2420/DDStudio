import { Spinner } from 'design-kit/core/display/spinner';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { baseName } from '../../../../base/common/path';
import { partOptions, type EmbedProps } from '../../../../editor/browser/embeds';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { workspaceFileUrl } from '../../../../platform/files/common/files';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { errorTitle } from '../../../../platform/notification/common/notification';
import { IEditorHost } from '../../../services/editor/browser/editorHostIdentifier';
import { IFileService } from '../../../services/files/common/fileService';
import { useTextModel } from '../../../services/textfile/browser/useTextModel';

const SourceView = lazy(() => import('../../../../editor/browser/editors/sourceView'));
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
  const files = useService(IFileService);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [view, setView] = useState<IDocumentView | null>(null);
  useEffect(() => {
    let isLeft = false;
    files.readBytes({ uri }).then((read) => !isLeft && setBytes(read.bytes), (reason: unknown) => !isLeft && setError(reason));
    return () => void (isLeft = true);
  }, [files, uri]);
  const options = partOptions(part);
  const page = Number(options.get('page')) || 1;
  const source = useMemo(() => bytes && { id: `embed:${uri}`, name: baseName(uri), bytes }, [bytes, uri]);
  const onView = useCallback((next: IDocumentView | null) => setView(next), []);
  useEffect(() => {
    if (view && page > 1) view.reveal({ kind: 'page', parts: [{ page, region: { x: 0, y: 0, width: 1, height: 0.01 } }] });
  }, [view, page]);
  if (error) return <p className="app-embed-missing">{errorTitle(error)}</p>;
  return (
    <div className="app-embed-pdf" style={{ height: Number(options.get('height')) || 400 }}>
      <Suspense fallback={<Spinner label="PDF 여는 중" />}>{source && <SourceView uri={uri} source={source} onView={onView} />}</Suspense>
    </div>
  );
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
