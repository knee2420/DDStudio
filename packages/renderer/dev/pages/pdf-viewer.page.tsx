import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import type { PdfSession, PickedText, RenderMarker, RenderSource } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import '../dev.css';
import { RED_BOX } from '../samplePdf';
import { loadSample, type SampleName } from '../samples';

const MARKERS: RenderMarker[] = [
  { id: 'm1', kind: 'evidence', page: 1, region: RED_BOX, label: '근거 1' },
  { id: 'm90', kind: 'warning', page: 90, region: RED_BOX, label: '위험 90' },
];
const NO_MARKERS: RenderMarker[] = [];
const CHOICES: { name: SampleName; label: string }[] = [
  { name: 'long', label: '120쪽' },
  { name: 'report', label: '보고서' },
  { name: 'application', label: '신청서' },
  { name: 'locked', label: '비밀번호(1234)' },
];

function PdfDemo({ log }: { log: (message: string) => void }) {
  const [source, setSource] = useState<RenderSource | null>(null);
  const [target, setTarget] = useState<{ page: number } | null>(null);
  const [page, setPage] = useState('');
  const [session, setSession] = useState<PdfSession | null>(null);
  const [marks, setMarks] = useState<string | null>(null);
  const onPageChange = useCallback((current: number, count: number) => setPage(`${current}쪽 / ${count}쪽`), []);
  const onPickText = useCallback((picked: PickedText) => log(`고른 글: ${picked.page}쪽 "${picked.text}"`), [log]);
  const choose = useCallback(async (name: SampleName) => {
    setTarget(null);
    setMarks(null);
    setSource(await loadSample(name));
  }, []);
  useEffect(() => void choose('long'), [choose]);
  const openFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) setSource({ id: `${file.name}:${file.lastModified}`, name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
  };
  const onSave = (bytes: Uint8Array, part?: { pages: number[] }) => {
    log(part ? `${part.pages.join(', ')}쪽만 저장: ${bytes.length.toLocaleString()}바이트` : `저장: ${bytes.length.toLocaleString()}바이트. 저장한 파일을 다시 열었습니다`);
    setTarget(null);
    setSource({ id: `saved:${Date.now()}`, name: '저장한 파일.pdf', bytes });
  };
  return (
    <>
      <div className="db-row">
        {CHOICES.map(({ name, label }) => <Button key={name} size="sm" onClick={() => void choose(name)}>{label}</Button>)}
        <label className="db-row">내 파일 열기 <input type="file" accept=".pdf,image/*" onChange={openFile} /></label>
      </div>
      <div className="db-row">
        <Button size="sm" onClick={() => setTarget({ page: 1 })}>1쪽 근거로</Button>
        <Button size="sm" onClick={() => setTarget({ page: 90 })}>90쪽 위험으로</Button>
        <Button size="sm" disabled={!session} onClick={() => void session!.run('exportMarks', {}).then(({ json }) => { setMarks(json); log(`표시만 뽑음: ${json.length.toLocaleString()}자`); })}>표시만 뽑기</Button>
        <Button size="sm" disabled={!session || !marks} onClick={() => void session!.run('importMarks', { json: marks! }).then(({ added, skipped }) => log(`표시 얹기: ${added}개 더함, ${skipped}개는 이미 있음`))}>뽑은 표시 얹기</Button>
        <span className="db-code-pill" data-testid="page">{page}</span>
      </div>
      <div className="renderer-demo">
        {source && (
          <RendererView
            providers={DEFAULT_PROVIDERS}
            source={source}
            markers={source.id === 'long' ? MARKERS : NO_MARKERS}
            target={target}
            editable
            author="나"
            onSession={setSession}
            onPageChange={onPageChange}
            onMarkerClick={(marker) => log(`표시 누름: ${marker.label}`)}
            onPickText={onPickText}
            onSave={onSave}
          />
        )}
      </div>
    </>
  );
}

export default {
  group: '도구',
  order: 4,
  title: 'PDF 도구',
  badge: 'EmbedPDF',
  exportPath: 'renderer/react',
  description: '사용자가 쓰는 도구를 모두 켠 화면입니다. 형광펜·메모·도형·손글씨, 글 찾기(Ctrl+F), 목차, 쪽 편집, 실행 취소, 저장을 써 봅니다. 저장하면 저장한 파일을 다시 열어 그대로 남았는지 보여 줍니다.',
  spec: [
    { name: 'source', type: '{ id, name, mime?, bytes }', description: '앱이 읽은 파일. 파일 경로는 받지 않는다' },
    { name: 'editable', type: 'boolean', description: '고치는 도구를 보일지. 기본은 읽기만' },
    { name: 'author', type: 'string', description: '사용자가 만든 표시에 적을 이름' },
    { name: 'markers', type: 'RenderMarker[]', description: '파일을 바꾸지 않고 겹쳐 그리는 표시. 쪽 크기를 1로 본 자리' },
    { name: 'onSave', type: '(bytes, part?) => void', description: '저장한 바이트. 파일에 쓰는 일은 앱이 한다' },
    { name: 'onPickText', type: '({ page, region, text }) => void', description: '글을 고를 때마다' },
  ],
  render: (log) => <PdfDemo log={log} />,
} satisfies BookPage;
