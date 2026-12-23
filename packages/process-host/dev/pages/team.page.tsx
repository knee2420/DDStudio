import type { BookPage } from 'dev-book';
import { Badge } from 'design-kit/core/display/badge';
import { Progress } from 'design-kit/core/display/progress';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { api, usePoll } from '../api';
import { TEAM_PRESETS, type JobView, type TeamView } from '../jobs';
import '../dev.css';

const STATE: Record<JobView['state'], { text: string; variant: 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | 'outline' }> = {
  waiting: { text: '기다림', variant: 'outline' },
  running: { text: '일하는 중', variant: 'accent' },
  done: { text: '완료', variant: 'success' },
  failed: { text: '실패', variant: 'danger' },
  cancelled: { text: '취소됨', variant: 'neutral' },
  refused: { text: '거절됨', variant: 'warning' },
};

function Team({ log }: { log: (message: string) => void }) {
  const [view, setView] = usePoll<TeamView>('teamView');
  const [preset, setPreset] = useState<(typeof TEAM_PRESETS)[number]>();
  const act = (label: string, method: string, input?: unknown) =>
    api<TeamView>(method, input).then((next) => (next && setView(next), log(label)), (error: Error) => log(`${label}: ${error.message}`));
  const jobs = view?.jobs ?? [];
  const count = (state: JobView['state']) => jobs.filter((job) => job.state === state).length;
  return (
    <>
      <div className="db-row">
        {TEAM_PRESETS.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={item === preset ? 'primary' : 'outline'}
            onClick={() => {
              setPreset(item);
              void act(`${item.title}: 프로세스 ${item.size}개에 일 ${item.jobs.length}개`, 'teamRun', { size: item.size, maxQueue: item.maxQueue, jobs: item.jobs });
            }}
          >
            {item.title}
          </Button>
        ))}
        <Button size="sm" variant="ghost" disabled={count('running') + count('waiting') === 0} onClick={() => act('모두 멈추기', 'teamStop')}>모두 멈추기</Button>
      </div>
      <p className="db-description">{preset ? `볼 것: ${preset.look}` : '상황을 하나 고르면 바로 시작합니다.'}</p>
      <div className="ph-cards">
        {view?.workers.map((worker, i) => {
          const job = jobs.find((j) => j.state === 'running' && j.worker === i);
          return (
            <div key={i} className="db-pane ph-pane" data-testid="worker">
              <div className="db-row">
                <strong>프로세스 {i + 1}</strong>
                <Badge variant={worker.state === 'running' ? 'success' : worker.state === 'failed' ? 'danger' : 'neutral'}>{worker.state}</Badge>
              </div>
              <p>{job ? job.name : worker.busy ? '준비 중' : '쉬는 중'}</p>
              <p>pid {worker.pid ?? '-'} · 재시작 {worker.restarts}회</p>
            </div>
          );
        })}
      </div>
      {jobs.length > 0 && (
        <>
          <span className="db-code-pill" data-testid="counts">
            일하는 중 {count('running')} · 기다림 {count('waiting')} · 완료 {count('done')} · 실패 {count('failed')} · 취소 {count('cancelled')} · 거절 {count('refused')}
          </span>
          <table className="db-spec-table ph-table">
            <thead>
              <tr><th>일</th><th>상태</th><th>진행</th><th>맡은 곳</th><th>결과</th><th>동작</th></tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>{job.name}</td>
                  <td><Badge variant={STATE[job.state].variant}>{STATE[job.state].text}</Badge></td>
                  <td>
                    <Progress value={job.step} max={job.steps} aria-label={`${job.name} 진행률`}>
                      <Progress.Track><Progress.Indicator /></Progress.Track>
                    </Progress>
                    {job.step} / {job.steps}
                  </td>
                  <td>{job.worker === null ? '-' : `프로세스 ${job.worker + 1}`}</td>
                  <td className="ph-output">{job.message}</td>
                  <td>
                    {(job.state === 'running' || job.state === 'waiting') && (
                      <Button size="xs" variant="outline" aria-label={`${job.name} 취소`} onClick={() => act(`취소: ${job.name}`, 'teamCancel', { id: job.id })}>취소</Button>
                    )}
                    {(job.state === 'failed' || job.state === 'refused') && (
                      <Button size="xs" variant="outline" aria-label={`${job.name} 다시`} onClick={() => act(`다시: ${job.name}`, 'teamRetry', { id: job.id })}>다시</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

export default {
  group: '시험',
  order: 51,
  title: '여러 에이전트 돌리기',
  badge: '4 상황',
  exportPath: 'process-host/node',
  description: '여러 일을 프로세스 몇 개에 나눠 맡깁니다. 프로세스는 진짜이고, 에이전트가 하는 일은 시간이 걸리는 흉내입니다.',
  spec: [
    { name: 'createProcessPool', type: '({ size, maxQueue, ...호스트 옵션 })', description: '프로세스는 필요할 때 띄우고, 하나가 한 번에 한 가지 일만 한다' },
    { name: 'run', type: '(method, params, { signal, onStart, onProgress, … })', description: '빈 곳에 맡기고, 없으면 줄을 선다. 제한 시간은 시작한 때부터 센다' },
    { name: 'stop', type: '() => Promise<void>', description: '기다리는 일을 취소하고 모두 끝낸다' },
    { name: '다시 하기', type: '맡긴 쪽의 몫', description: '두 번 해도 되는 일인지는 앱만 알기 때문에 자동으로 다시 하지 않는다' },
  ],
  render: (log) => <Team log={log} />,
} satisfies BookPage;
