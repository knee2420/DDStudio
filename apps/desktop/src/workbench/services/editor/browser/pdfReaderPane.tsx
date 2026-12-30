import './embeds.css';
import type { Uri } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import type { PdfRenderProps } from 'editor-blocknote';
import { OWN_INPUT } from 'editor-blocknote/light';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { baseName } from '../../../../base/common/path';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { ServiceProvider, useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { IInstantiationService } from '../../../../platform/instantiation/common/instantiation';
import { errorTitle } from '../../../../platform/notification/common/notification';
import type { IDocumentIndex } from '../../files/common/documentIndex';
import { IFileService } from '../../files/common/fileService';

const SourceView = lazy(() => import('../../../../editor/browser/editors/sourceView'));
const isWebAddress = (target: string) => /^[a-z][a-z\d+.-]*:/i.test(target);

export interface PdfReaderPaneProps {
  uri: Uri;
  /** 처음 여는 쪽. 읽으며 넘긴 쪽은 어디에도 적지 않는다. 보기만 해도 문서가 고쳐지면 안 된다 */
  page?: number;
  height?: number;
}

/** 글 안에서 PDF를 읽는 상자. `![[파일.pdf]]`와 `pdf` 블록이 함께 쓴다 */
export function PdfReaderPane({ uri, page = 1, height = 400 }: PdfReaderPaneProps) {
  const files = useService(IFileService);
  // 엔진은 같은 id를 두 번 열지 못한다. 상자마다 React의 뿌리가 달라 useId는 겹친다
  const [boxId] = useState(() => crypto.randomUUID());
  const [file, setFile] = useState<{ uri: Uri; version: string; bytes: Uint8Array } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [view, setView] = useState<IDocumentView | null>(null);
  useEffect(() => {
    let isLeft = false;
    const load = () =>
      void files.readBytes({ uri }).then(
        (read) => {
          if (isLeft) return;
          setError(null);
          setFile((now) => (now?.uri === uri && now.version === read.version ? now : { uri, ...read }));
        },
        (reason: unknown) => !isLeft && setError(reason),
      );
    load();
    const subscription = files.onDidChange((changes) => changes.some((change) => change.uri === uri) && load());
    return () => {
      isLeft = true;
      subscription.dispose();
    };
  }, [files, uri]);
  const source = useMemo(() => file && { id: `pdf:${boxId}:${file.version}`, name: baseName(file.uri), bytes: file.bytes }, [boxId, file]);
  useEffect(() => {
    if (view && source && page > 1) view.reveal({ kind: 'page', parts: [{ page, region: { x: 0, y: 0, width: 1, height: 0.01 } }] });
  }, [view, source, page]);
  if (error) return <p className="app-embed-missing">{errorTitle(error)}</p>;
  return (
    <div className="app-embed-pdf" style={{ height }} {...OWN_INPUT}>
      <Suspense fallback={<Spinner label="PDF 여는 중" />}>{source && <SourceView uri={uri} source={source} onView={setView} />}</Suspense>
    </div>
  );
}

/** `pdf` 블록의 본문. 웹 주소와 없는 파일은 편집기에 맡긴다 */
export function renderPdfBlock(services: IInstantiationService, index: IDocumentIndex, from: Uri, { url, page, height }: PdfRenderProps) {
  if (!url || isWebAddress(url) || index.isMissing(url, from)) return null;
  return (
    <ServiceProvider services={services}>
      <PdfReaderPane uri={index.resolveNow(url, from)} page={page ?? 1} height={height ?? 480} />
    </ServiceProvider>
  );
}
