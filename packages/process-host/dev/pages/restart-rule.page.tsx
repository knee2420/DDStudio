import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { useState } from 'react';
import { DEFAULT_RESTART, nextRestartDelay } from '../../src/index';
import '../dev.css';

const FIELDS = [
  { key: 'maxRestarts', label: '다시 켜는 횟수' },
  { key: 'windowMs', label: '횟수를 세는 기간(ms)' },
  { key: 'baseDelayMs', label: '첫 대기(ms)' },
  { key: 'maxDelayMs', label: '가장 긴 대기(ms)' },
] as const;

/** 죽은 간격만으로 규칙이 어떻게 판단하는지 차례로 계산한다 */
function simulate(gaps: number[], policy: typeof DEFAULT_RESTART) {
  let now = 0;
  const crashes: number[] = [];
  return gaps.map((gap) => {
    now += gap;
    crashes.push(now);
    return { at: now, delay: nextRestartDelay(crashes, now, policy) };
  });
}

const PRESETS = [
  { label: '켜자마자 연달아 죽음', gaps: [0, 1_000, 1_000, 1_000] },
  { label: '30초에 한 번씩 죽음', gaps: [0, 30_000, 30_000, 30_000, 30_000] },
  { label: '하루에 한 번 죽음', gaps: [0, 86_400_000, 86_400_000, 86_400_000, 86_400_000] },
];
const clock = (ms: number) => (ms >= 3_600_000 ? `${ms / 3_600_000}시간` : `${ms / 1_000}초`);

function RestartRule() {
  const [policy, setPolicy] = useState(DEFAULT_RESTART);
  const [gaps, setGaps] = useState(PRESETS[0]!.gaps);
  const steps = simulate(gaps, policy);
  const gaveUp = steps.findIndex((step) => step.delay === null);
  const shown = gaveUp < 0 ? steps : steps.slice(0, gaveUp + 1);
  return (
    <>
      <div className="db-row">
        {PRESETS.map((preset) => (
          <Button key={preset.label} size="sm" variant="outline" onClick={() => setGaps(preset.gaps)}>{preset.label}</Button>
        ))}
        <Button size="sm" disabled={gaveUp >= 0} onClick={() => setGaps([...gaps, 1_000])}>1초 뒤 또 죽음</Button>
      </div>
      <div className="db-row">
        {FIELDS.map(({ key, label }) => (
          <label key={key} className="ph-field">
            {label}
            <Input type="number" min={0} value={policy[key]} onChange={(e) => setPolicy({ ...policy, [key]: Math.max(0, Number(e.target.value)) })} />
          </label>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setPolicy(DEFAULT_RESTART)}>기본값</Button>
      </div>
      <table className="db-spec-table ph-table" data-testid="steps">
        <thead>
          <tr><th>죽은 때</th><th>판단</th></tr>
        </thead>
        <tbody>
          {shown.map((step, i) => (
            <tr key={i}>
              <td>{clock(step.at)}</td>
              <td>
                {step.delay === null ? (
                  <><Badge variant="danger">포기</Badge> 최근 {clock(policy.windowMs)} 안에 {policy.maxRestarts}번 넘게 죽음</>
                ) : (
                  <><Badge variant="success">다시 켬</Badge> {step.delay}ms 기다린 뒤</>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export default {
  group: '코어',
  order: 40,
  title: '재시작 규칙',
  badge: '계산',
  exportPath: 'process-host',
  description: '죽었을 때 얼마나 기다렸다 다시 켜고, 언제 포기하는지 봅니다. 프로세스 없이 규칙만 계산합니다.',
  spec: [
    { name: 'maxRestarts', type: 'number (기본 3)', description: '기간 안에 이보다 많이 죽으면 failed가 된다' },
    { name: 'windowMs', type: 'number (기본 60000)', description: '이보다 오래전에 죽은 것은 세지 않는다' },
    { name: 'baseDelayMs / maxDelayMs', type: 'number (기본 200 / 5000)', description: '연달아 죽을 때마다 대기 시간이 두 배가 되고, 최대값에서 멈춘다' },
  ],
  render: () => <RestartRule />,
} satisfies BookPage;
