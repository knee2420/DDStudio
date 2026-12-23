import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import type { StorePageMeta } from '../page';
import { sandbox } from '../sandboxClient';
import { LAB_SCENARIOS, type LabReport, type LabScenario, type LabState } from '../sandboxContract';

const LABELS: Record<LabScenario, string> = {
  success: '정상 업그레이드',
  throws: '중간에 실패',
  'breaks-foreign-key': '외래 키 깨짐',
};

function StatePane({ title, state }: { title: string; state: LabState }) {
  return (
    <section className="ls-pane" aria-label={title}>
      <strong>{title}</strong>
      <span>적용됨: {state.appliedMigrations.join(', ')}</span>
      <span>sessions 열: {state.sessionColumns.join(', ')}</span>
      <span>
        세션 {state.sessions.length}개 · 메시지 {state.messageCount}개
      </span>
      <pre className="ls-pre">{JSON.stringify(state.sessions, null, 2)}</pre>
    </section>
  );
}

function MigrationLab({ log }: { log: (msg: string) => void }) {
  const [report, setReport] = useState<LabReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (scenario: LabScenario) => {
    try {
      setError(null);
      const next = await sandbox.runMigrationLab(scenario);
      setReport(next);
      log(`${LABELS[scenario]}: ${next.error ? next.error.code : '성공'}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <div className="ls-row">
        {LAB_SCENARIOS.map((s) => (
          <Button key={s} size="sm" variant="outline" onClick={() => void run(s)}>
            {LABELS[s]}
          </Button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <div className="ls-row" data-testid="lab-result">
            <Badge variant={report.error ? 'outline' : 'success'}>{report.error ? report.error.code : '성공'}</Badge>
            <span>{report.error?.message ?? `실행 전 백업: ${report.backupFile}`}</span>
          </div>
          <div className="ls-compare">
            <StatePane title="실행 전" state={report.before} />
            <StatePane title="실행 후" state={report.after} />
          </div>
        </>
      )}
    </>
  );
}

const page: StorePageMeta = {
  group: 'scenario',
  order: 1,
  title: 'Migration Simulator',
  badge: 'live',
  exportPath: '.sandbox/migration-lab/lab.db',
  description: 'v1 DB를 새로 만들어 채운 뒤 시뮬레이션용 v2로 올립니다. 실패하면 실행 전 상태로 돌아가야 합니다.',
  render: (log) => <MigrationLab log={log} />,
};

export default page;
