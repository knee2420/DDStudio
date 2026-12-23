import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useEffect, useState } from 'react';
import type { TaskStatus } from '../../src/index';
import type { StorePageMeta } from '../page';
import { sandbox } from '../sandboxClient';
import type { QueueState } from '../sandboxContract';

const VARIANTS: Record<TaskStatus, 'accent' | 'success' | 'outline'> = {
  queued: 'outline',
  running: 'accent',
  succeeded: 'success',
  failed: 'outline',
  cancelled: 'outline',
};

const time = (ms: number) => new Date(ms).toLocaleTimeString('ko-KR', { hour12: false });

function TaskQueue({ log }: { log: (msg: string) => void }) {
  const [state, setState] = useState<QueueState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => setState(await sandbox.queue()), []);

  const run = async (job: () => Promise<string>) => {
    try {
      setError(null);
      log(await job());
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    refresh().catch((e: Error) => setError(e.message));
  }, [refresh]);

  const enqueue = async (key?: string) => {
    const { created, task } = await sandbox.enqueueTask(key);
    return created ? `추가: ${task.id.slice(0, 8)}` : `이미 있는 작업: ${task.id.slice(0, 8)} (${task.status})`;
  };

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="ls-row">
        <Button size="sm" variant="primary" onClick={() => void run(() => enqueue())}>
          작업 추가
        </Button>
        <Button size="sm" variant="outline" onClick={() => void run(() => enqueue('sandbox-same-key'))}>
          같은 키로 추가
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void run(async () => {
              const { task } = await sandbox.claimTask();
              return task ? `선점: ${task.id.slice(0, 8)} (${task.attempts}번째)` : '지금 실행할 작업이 없습니다';
            })
          }
        >
          다음 작업 선점
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void run(async () => {
              const r = await sandbox.restartApp();
              return `재시작: 다시 대기 ${r.requeued}개, 실패 처리 ${r.failed}개`;
            })
          }
        >
          앱 재시작 흉내
        </Button>
      </div>
      {!state || state.tasks.length === 0 ? (
        <p>작업이 없습니다.</p>
      ) : (
        <div className="ls-table-scroll">
          <table className="ls-spec-table" data-testid="tasks">
            <thead>
              <tr>
                <th>작업</th>
                <th>상태</th>
                <th>시도</th>
                <th>실행 기록</th>
                <th>동작</th>
              </tr>
            </thead>
            <tbody>
              {state.tasks.map((task) => (
                <tr key={task.id}>
                  <td>
                    <code>{task.id.slice(0, 8)}</code>
                    {task.idempotencyKey && <div>{task.idempotencyKey}</div>}
                  </td>
                  <td>
                    <Badge variant={VARIANTS[task.status]}>{task.status}</Badge>
                    {task.status === 'queued' && task.runAt > state.now && <div>{time(task.runAt)}부터</div>}
                    {task.leaseExpiresAt !== null && <div>선점 만료 {time(task.leaseExpiresAt)}</div>}
                  </td>
                  <td>
                    {task.attempts} / {task.maxAttempts}
                  </td>
                  <td>
                    {task.runs.map((r) => (
                      <div key={r.id}>
                        #{r.attempt} {r.status}
                        {r.error && ` — ${r.error}`}
                      </div>
                    ))}
                  </td>
                  <td>
                    <div className="ls-row">
                      {task.status === 'running' && (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => void run(async () => ((await sandbox.completeTask(task)).ok ? '완료했습니다' : '선점을 잃어 무시했습니다'))}
                          >
                            완료
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              void run(async () => {
                                const { task: next } = await sandbox.failTask(task);
                                return next ? `실패 → ${next.status}` : '선점을 잃어 무시했습니다';
                              })
                            }
                          >
                            실패
                          </Button>
                        </>
                      )}
                      {(task.status === 'running' || task.status === 'queued') && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => void run(async () => ((await sandbox.cancelTask(task)).ok ? '취소했습니다' : '이미 끝난 작업입니다'))}
                        >
                          취소
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const page: StorePageMeta = {
  group: 'scenario',
  order: 2,
  title: 'Task Queue',
  badge: 'live',
  exportPath: 'store.tasks',
  description: '작업을 넣고 선점·완료·실패시키거나, 실행 도중 앱이 다시 시작된 상황을 흉내 냅니다. 선점은 30초 동안 유효합니다.',
  spec: [
    { name: 'enqueue', type: '(input) => Promise<{ task, created }>', description: '같은 idempotencyKey가 있으면 기존 작업을 준다' },
    { name: 'claimNext', type: '({ leaseMs, kinds? }) => Promise<Task | null>', description: '실행할 때가 된 작업 하나를 선점한다' },
    { name: 'complete / fail', type: '(claim, …) => Promise<…>', description: '선점을 잃었으면 아무것도 바꾸지 않는다' },
    { name: 'recover', type: "('all' | 'expired') => Promise<{ requeued, failed }>", description: '결과 없이 멈춘 작업을 거둔다' },
  ],
  render: (log) => <TaskQueue log={log} />,
};

export default page;
