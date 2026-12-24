import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useRef, useState } from 'react';
import type { PdfCommandName, PdfSession } from '../../src/index';
import { DEFAULT_PROVIDERS, RendererView } from '../../src/react';
import { show, useApproval } from '../agent';
import '../dev.css';
import { useSample } from '../samples';

const EXAMPLES: [group: string, commands: Partial<Record<PdfCommandName, unknown>>][] = [
  ['읽기', { info: {}, readText: { pages: [2] }, readPieces: { pages: [2] }, outline: {}, pageImage: { page: 2, width: 600 }, search: { text: '\\d+(\\.\\d+)?%', regex: true, limit: 5 } }],
  ['근거', { locate: { quote: '연평균 성장률은 17.5%이며' }, checkEvidence: { evidence: { quote: '연평균 성장률은 17.5%이며', parts: [{ page: 1, region: { x: 0.1, y: 0.1, width: 0.3, height: 0.02 } }] } } }],
  ['표시', { listMarks: {}, addMarks: { marks: [{ kind: 'highlight', quote: '1,240억 원', text: '핵심' }, { kind: 'box', parts: [{ page: 2, region: { x: 0.09, y: 0.21, width: 0.82, height: 0.18 } }], text: '표' }] }, updateMark: { id: '(표시 id)', text: '바꾼 메모' }, replyMark: { id: '(표시 id)', text: '확인했습니다' }, reviewMark: { id: '(표시 id)', status: 'accepted' }, removeMarks: { ids: ['(표시 id)'] }, exportMarks: {}, importMarks: { json: '(뽑은 표시)' } }],
  ['양식', { listFields: {}, fillFields: { values: { company: '가상 상사' } } }],
  ['쪽', { rotatePages: { pages: [1], by: 90 }, movePages: { pages: [2], before: 1 }, insertBlankPage: { before: 1 }, insertPdf: { bytes: '(지금 파일)' }, deletePages: { pages: [1] }, extractPages: { pages: [1, 2] } }],
  ['가리기', { applyRedactions: {} }],
  ['기록', { undo: {}, redo: {}, save: {} }],
];
const inputOf = (command: PdfCommandName) => EXAMPLES.find(([, commands]) => command in commands)![1][command];

function Lab({ log }: { log: (message: string) => void }) {
  const [sample, setSample] = useState<'report' | 'application'>('report');
  const source = useSample(sample);
  const [session, setSession] = useState<PdfSession | null>(null);
  const [command, setCommand] = useState<PdfCommandName>('info');
  const [input, setInput] = useState('{}');
  const [asAgent, setAsAgent] = useState(false);
  const [output, setOutput] = useState<{ ok: boolean; text: string; image?: string } | null>(null);
  const exported = useRef('');
  const { approve, dialog } = useApproval();
  useEffect(() => () => { if (output?.image) URL.revokeObjectURL(output.image); }, [output]);

  const choose = async (next: PdfCommandName) => {
    setCommand(next);
    // 표시 id가 필요한 명령에는 지금 있는 첫 표시를 넣어 준다
    const text = JSON.stringify(inputOf(next), null, 2);
    const id = text.includes('(표시 id)') ? (await session?.run('listMarks', {}))?.marks[0]?.id : undefined;
    setInput(id ? text.replace('(표시 id)', id) : text);
  };
  const run = async () => {
    const started = performance.now();
    try {
      // JSON에 적을 수 없는 값은 이름으로 적고 여기서 바꿔 넣는다
      const values: unknown = JSON.parse(input, (_key, value: unknown) => (value === '(지금 파일)' ? source!.bytes : value === '(뽑은 표시)' ? exported.current : value));
      const result: unknown = await session!.run(command, values as never, asAgent ? { agent: '시험 에이전트' } : {});
      if (command === 'exportMarks') exported.current = (result as { json: string }).json;
      const image = command === 'pageImage' ? URL.createObjectURL(new Blob([(result as { bytes: Uint8Array<ArrayBuffer> }).bytes], { type: 'image/png' })) : undefined;
      setOutput({ ok: true, text: show(result), image });
      log(`${command}: ${Math.round(performance.now() - started)}ms`);
    } catch (error) {
      setOutput({ ok: false, text: `${(error as { code?: string }).code ?? '입력 오류'}: ${(error as Error).message}` });
    }
  };
  return (
    <>
      <div className="renderer-commands">
        {EXAMPLES.map(([group, commands]) => (
          <div key={group} className="db-row">
            <strong>{group}</strong>
            {(Object.keys(commands) as PdfCommandName[]).map((name) => <Button key={name} size="xs" variant={name === command ? 'primary' : 'outline'} onClick={() => void choose(name)}>{name}</Button>)}
          </div>
        ))}
      </div>
      <div className="renderer-split">
        <div className="renderer-lab">
          <textarea aria-label="넣을 값 (JSON)" rows={8} spellCheck={false} value={input} onChange={(event) => setInput(event.target.value)} />
          <div className="db-row">
            <Button variant="primary" disabled={!session} onClick={() => void run()}>{command} 실행</Button>
            <label><input type="checkbox" checked={asAgent} onChange={(event) => setAsAgent(event.target.checked)} /> 에이전트로 부르기</label>
            <Button size="sm" onClick={() => setSample(sample === 'report' ? 'application' : 'report')}>{sample === 'report' ? '신청서로 바꾸기' : '보고서로 바꾸기'}</Button>
          </div>
          {output && <Badge variant={output.ok ? 'success' : 'danger'}>{output.ok ? '성공' : '실패'}</Badge>}
          {output?.image && <img src={output.image} alt="받은 쪽 그림" />}
          <pre className="db-pre" aria-label="결과">{output?.text ?? '명령을 고르고 실행해 보세요.'}</pre>
        </div>
        <div className="renderer-demo">
          {source && <RendererView providers={DEFAULT_PROVIDERS} source={source} editable author="나" approve={approve} onSession={setSession} />}
        </div>
      </div>
      {dialog}
    </>
  );
}

export default {
  group: '도구',
  order: 5,
  title: '명령 실험실',
  badge: '27개',
  exportPath: 'renderer, renderer/node',
  description: '사용자와 에이전트가 함께 쓰는 명령을 하나씩 불러 결과를 봅니다. 오른쪽 PDF에 바로 반영되고, 에이전트로 부르면 권한과 승인 검사가 붙습니다. 화면 없이 쓰는 renderer/node도 이름과 결과가 같습니다.',
  spec: [
    { name: 'openPdf(bytes, options?)', type: 'Promise<OpenedPdf>', description: 'renderer/node. 화면 없이 열고 같은 명령을 부른다' },
    { name: 'run(command, input, { agent? })', type: 'Promise<결과>', description: '앞 명령이 끝난 뒤 차례로 한다' },
    { name: 'PdfError.code', type: 'invalidInput · notFound · notApproved · notYours · password · broken · failed', description: '실패한 까닭' },
  ],
  render: (log) => <Lab log={log} />,
} satisfies BookPage;
