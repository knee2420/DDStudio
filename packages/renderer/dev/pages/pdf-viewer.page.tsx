import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useState, type ChangeEvent } from 'react';
import type { PickedText, RenderMarker, RenderSource } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import '../dev.css';
import { makeSamplePdf, RED_BOX } from '../samplePdf';

const SAMPLE: RenderSource = { id: 'sample', name: 'sample.pdf', bytes: makeSamplePdf(120) };
const MARKERS: RenderMarker[] = [
  { id: 'm1', kind: 'evidence', page: 1, region: RED_BOX, label: '근거 1' },
  { id: 'm90', kind: 'warning', page: 90, region: RED_BOX, label: '위험 90' },
];

function PdfDemo({ log }: { log: (message: string) => void }) {
  const [source, setSource] = useState(SAMPLE);
  const [target, setTarget] = useState<{ page: number } | null>(null);
  const [page, setPage] = useState('');
  const onPageChange = useCallback((current: number, count: number) => setPage(`${current}쪽 / ${count}쪽`), []);
  const onPickText = useCallback((picked: PickedText) => log(`고른 글: ${picked.page}쪽 "${picked.text}"`), [log]);
  const openFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) setSource({ id: `${file.name}:${file.lastModified}`, name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
  };
  return (
    <>
      <div className="db-row">
        <Button size="sm" onClick={() => setTarget({ page: 1 })}>1쪽 근거로</Button>
        <Button size="sm" onClick={() => setTarget({ page: 90 })}>90쪽 위험으로</Button>
        <label className="db-row">내 파일 열기 <input type="file" accept=".pdf,image/*" onChange={openFile} /></label>
        <span className="db-code-pill" data-testid="page">{page}</span>
      </div>
      <div className="renderer-demo">
        <RendererView
          providers={DEFAULT_PROVIDERS}
          source={source}
          markers={source === SAMPLE ? MARKERS : []}
          target={target}
          onPageChange={onPageChange}
          onMarkerClick={(marker) => log(`표시 누름: ${marker.label}`)}
          onPickText={onPickText}
        />
      </div>
    </>
  );
}

export default {
  group: '보기',
  order: 1,
  title: 'PDF Viewer',
  badge: 'EmbedPDF',
  exportPath: 'renderer/react',
  description: '120쪽 PDF를 넘기고 확대하고, 원본을 바꾸지 않은 채 근거 자리를 표시합니다. 글을 끌어서 고르면 쪽과 자리를 알려 줍니다.',
  spec: [
    { name: 'source', type: '{ id, name, mime?, bytes }', description: '앱이 읽은 파일. 파일 경로는 받지 않는다' },
    { name: 'markers', type: 'RenderMarker[]', description: '쪽 크기를 1로 본 자리라 확대해도 맞는다' },
    { name: 'target', type: '{ page } | null', description: '인용을 눌렀을 때 옮길 쪽' },
    { name: 'onPickText', type: '({ page, region, text }) => void', description: '고른 글을 문서에 인용할 때' },
  ],
  render: (log) => <PdfDemo log={log} />,
} satisfies BookPage;
