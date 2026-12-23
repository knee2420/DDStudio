import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { createMemoryProvider, FileSystemError, type FileSystemEvent } from '../../src/index';
import type { FsPageMeta } from '../page';

function AtomicScenarioDemo({ log }: { log: (msg: string) => void }) {
  const [steps, setSteps] = useState<string[]>([]);

  const runScenario = async () => {
    const out: string[] = [];
    const seen: FileSystemEvent[] = [];
    const fs = createMemoryProvider({ initialFiles: { 'doc.md': 'v1' } });
    const unsub = fs.watch(null, (ev) => seen.push(...ev));

    const r1 = await fs.readFile('doc.md');
    out.push(`1. 초기 읽기: version=${r1.version.slice(0, 8)}`);

    await fs.writeFile('doc.md', 'v2-self', { expectedVersion: r1.version });
    out.push(`2. 정상 저장 (self): source=${seen.at(-1)?.source}`);

    await fs.simulateExternalWrite('doc.md', 'v3-external');
    out.push(`3. 외부 프로세스 수정: source=${seen.at(-1)?.source}`);

    try {
      await fs.writeFile('doc.md', 'v4-stale', { expectedVersion: r1.version });
    } catch (err) {
      if (err instanceof FileSystemError) {
        out.push(`4. 구버전으로 저장 시도 → ${err.code} 차단 (최신=${err.currentVersion?.slice(0, 8)})`);
      }
    }
    unsub();
    await fs.dispose();
    setSteps(out);
    log('Atomic & Conflict scenario executed');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="fs-row">
        <Button size="sm" variant="primary" onClick={() => void runScenario()}>충돌 · Self-Echo 시나리오 실행</Button>
        <Badge variant="info">SHA-256 낙관적 동시성 + WatchBatcher</Badge>
      </div>
      <pre className="fs-pre">{steps.length > 0 ? steps.join('\n') : '실행 버튼을 눌러 4단계 시나리오를 확인하세요.'}</pre>
    </div>
  );
}

const page: FsPageMeta = {
  group: 'core',
  order: 4,
  title: 'Atomic · Conflict · Self-Echo',
  badge: 'core',
  exportPath: "import { checkWritePreconditions, WatchBatcher, WriteQueue } from 'filesystem';",
  description: '동일 경로 쓰기 직렬화(WriteQueue), 구버전 충돌 차단(CONFLICT), 자기 저장 에코 억제(self vs external) 동작을 시연합니다.',
  render: (log) => <AtomicScenarioDemo log={log} />,
};

export default page;
