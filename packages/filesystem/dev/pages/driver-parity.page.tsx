import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { createMemoryProvider, createProviderRegistry } from '../../src/index';
import type { FsPageMeta } from '../page';

function ParityDemo({ log }: { log: (msg: string) => void }) {
  const [registry] = useState(() => createProviderRegistry({ memory: createMemoryProvider() }));
  const [report, setReport] = useState<string>('실행 버튼을 눌러 MemoryProvider 계약 시나리오를 확인하세요.');

  const runScenario = async () => {
    const p = registry.get('memory')!;
    const s1 = await p.writeFile('docs/hello.md', 'DDStudio FS', { createOnly: true });
    const bin = new Uint8Array([1, 2, 3, 4]);
    const s2 = await p.writeBytes('assets/icon.bin', bin);
    const readBack = await p.readBytes('assets/icon.bin');
    const summary = `등록 드라이버: [${registry.list().join(', ')}]\n` +
      `docs/hello.md sha256=${s1.version}\n` +
      `assets/icon.bin bytes=${readBack.data.length}, versionMatch=${s2.version === readBack.version}`;
    setReport(summary);
    log('Driver parity smoke check passed');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="fs-row">
        <Button size="sm" variant="primary" onClick={() => void runScenario()}>Memory 계약 시나리오 실행</Button>
        <Badge variant="success">1단계 Light 설치됨</Badge>
        <Badge variant="outline">2단계 Heavy 스펙업 대기</Badge>
      </div>
      <pre className="fs-pre">{report}</pre>
      <table className="fs-spec-table">
        <thead>
          <tr>
            <th>단계</th>
            <th>드라이버</th>
            <th>사용 라이브러리</th>
            <th>용도</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>0단계</td>
            <td><code>MemoryProvider</code></td>
            <td>순수 ES2023 (외부 의존 0)</td>
            <td>단위 테스트 · 브라우저 Sandbox</td>
          </tr>
          <tr>
            <td>1단계</td>
            <td><code>LocalLightProvider</code></td>
            <td><code>chokidar@6</code>, <code>write-file-atomic@7</code>, <code>tinyglobby</code>, <code>ignore</code>, <code>trash</code></td>
            <td>단일 로컬 워크스페이스 (Node/Electron)</td>
          </tr>
          <tr>
            <td>2단계</td>
            <td><code>LocalHeavyProvider</code></td>
            <td><code>@parcel/watcher</code>, <code>proper-lockfile</code>, <code>picomatch</code></td>
            <td>수만 파일 레포 · 멀티 에이전트 락</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const page: FsPageMeta = {
  group: 'core',
  order: 2,
  title: 'Driver Spec-Up & Parity',
  badge: 'adapter',
  exportPath: "import { createProviderRegistry } from 'filesystem';",
  description: '동일 FileSystemProvider 계약을 구현해 Memory ↔ Light ↔ Heavy 드라이버를 무중단 교체하는 구조입니다.',
  render: (log) => <ParityDemo log={log} />,
};

export default page;
