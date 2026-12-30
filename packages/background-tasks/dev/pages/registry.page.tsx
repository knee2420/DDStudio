import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { KindView } from '../consoleTypes';
import '../dev.css';

const EXAMPLE = `tasks.register({
  name: 'video.transcribe',
  label: '영상 받아쓰기',
  parse: (input) => VideoInput.parse(input),
  split: ({ files }) => files.map((file) => ({ key: file, input: file })),
  uses: ['cpu'],                              // 자리 수는 앱이 정한다
  retry: { times: 1, baseDelayMs: 1_000 },    // 두 번 해도 되는 일에만
  afterRestart: 'continue',
  place: 'worker',                            // 일꾼 프로세스에서
  async run(file, { call, report }) {
    const text = await call('transcribe', { file }, (done) => report({ done, total: 100 }));
    return { summary: \`\${text.length}자\`, result: text };
  },
});`;

function Registry() {
  const [kinds, setKinds] = useState<KindView[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void api<KindView[]>('kinds').then(setKinds, (e: Error) => setError(e.message)), []);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="db-table-scroll">
        <table className="db-spec-table bt-table">
          <thead>
            <tr><th>종류</th><th>자원</th><th>같은 묶음</th><th>저절로 다시</th><th>앱을 다시 켜면</th><th>시간 제한</th><th>도는 곳</th></tr>
          </thead>
          <tbody>
            {kinds.map((kind) => (
              <tr key={kind.name} data-testid={kind.name}>
                <td><strong>{kind.label}</strong><br /><code>{kind.name}</code></td>
                <td>{kind.uses.join(', ')}</td>
                <td>{kind.group}</td>
                <td>{kind.retry}</td>
                <td>{kind.afterRestart}</td>
                <td>{kind.timeout}</td>
                <td>{kind.place} {kind.refused && <Badge variant="danger">{kind.refused}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="bt-section">
        <h3>새 도구를 더하는 법</h3>
        <p>아래처럼 한 번 등록하면 줄 서기, 진행률, 멈추기, 다시 하기, 되살리기가 함께 따라옵니다.</p>
        <pre className="db-pre">{EXAMPLE}</pre>
      </div>
    </>
  );
}

export default {
  group: '써 보기',
  order: 11,
  title: '등록된 도구',
  badge: '등록소',
  exportPath: 'background-tasks',
  description: '오래 걸리는 도구마다 규칙을 적어 등록합니다. 여기 있는 것은 시험용이고, 앱의 진짜 도구는 아직 옮기지 않았습니다.',
  spec: [
    { name: 'split', type: '(input) => { key, label?, input, group? }[]', description: '항목으로 나눈다. key가 같으면 한 번만 한다' },
    { name: 'uses', type: 'string[]', description: '쓰는 자원. 자원마다 따로 줄을 서므로 문서 뜯기가 웹 읽기를 막지 않는다' },
    { name: 'group', type: '{ limit, gapMs? }', description: '같은 사이트나 같은 모델 연결에 몰리지 않게 한다' },
    { name: 'retry', type: '{ times, baseDelayMs, maxDelayMs? }', description: '두 번 해도 되는 일에만 적는다' },
    { name: 'sandbox', type: '(item) => { read, write, network, env, … }', description: '믿을 수 없는 코드. 적지 않은 것은 막히고, 격리할 곳이 없으면 거절한다' },
  ],
  render: () => <Registry />,
} satisfies BookPage;
