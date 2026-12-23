import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { ScenarioInfo, ScenarioResult } from '../scenarioTypes';
import '../dev.css';

/** 시험을 돌리고 기대와 실제를 비교한다. packageId가 없으면 사고 대응 시험을 보여 준다 */
export function CheckTable({ log, packageId }: { log: (message: string) => void; packageId?: string }) {
  const [list, setList] = useState<ScenarioInfo[]>([]);
  const [results, setResults] = useState<Record<string, ScenarioResult>>({});
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    api<ScenarioInfo[]>('scenarios').then((all) => setList(all.filter((s) => s.package === packageId)), (e: Error) => setError(e.message));
    return () => void (left.current = true);
  }, [packageId]);

  // 서로 느려지게 하지 않도록 하나씩 돌린다
  const run = async (targets: ScenarioInfo[]) => {
    setError(null);
    setResults((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !targets.some((t) => t.id === id))));
    try {
      for (const target of targets) {
        if (left.current) return;
        setRunning(target.id);
        const result = await api<ScenarioResult>('runScenario', { id: target.id });
        setResults((prev) => ({ ...prev, [target.id]: result }));
        log(`${result.pass ? '통과' : '실패'}: ${target.title} (${result.ms}ms)`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(null);
    }
  };

  const done = Object.values(results);
  const failed = done.filter((r) => !r.pass).length;
  const roles = [...new Set(list.map((s) => s.role))];
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="db-row">
        <Button size="sm" variant="primary" disabled={running !== null || list.length === 0} onClick={() => run(list)}>모두 실행</Button>
        <Badge variant={failed ? 'danger' : done.length > 0 && done.length === list.length ? 'success' : 'neutral'} data-testid="summary">
          {list.length}개 중 통과 {done.length - failed} · 실패 {failed}
        </Badge>
      </div>
      <table className="db-spec-table ph-table">
        <thead>
          <tr><th>상황</th><th>기대한 결과와 실제 결과</th><th>실행</th></tr>
        </thead>
        <tbody>
          {roles.map((role) => (
            <Fragment key={role}>
              <tr data-head hidden={packageId !== undefined}>
                <td colSpan={2}>{role}</td>
                <td><Button size="xs" variant="ghost" disabled={running !== null} onClick={() => run(list.filter((s) => s.role === role))}>묶음 실행</Button></td>
              </tr>
              {list.filter((s) => s.role === role).map((scenario) => {
                const result = results[scenario.id];
                return (
                  <tr key={scenario.id} data-testid={scenario.id}>
                    <td>
                      <div className="ph-section">
                        <strong>{scenario.title}</strong>
                        <p>{scenario.why}</p>
                        <p>준비: {scenario.setup}</p>
                        {scenario.code && <pre className="db-pre">{scenario.code}</pre>}
                      </div>
                    </td>
                    <td>
                      {!result && (running === scenario.id ? '실행 중…' : '아직 실행하지 않음')}
                      {result && (
                        <div className="ph-section">
                          {result.checks.map((check) => (
                            <div key={check.expected}>
                              <Badge variant={check.pass ? 'success' : 'danger'}>{check.pass ? '통과' : '실패'}</Badge> {check.expected}
                              <p className="ph-output">실제: {check.actual}</p>
                            </div>
                          ))}
                          {result.events.length > 0 && (
                            <details>
                              <summary>상태가 바뀐 과정 ({result.ms}ms)</summary>
                              <pre className="db-pre">{result.events.join('\n')}</pre>
                            </details>
                          )}
                        </div>
                      )}
                    </td>
                    <td><Button size="xs" variant="outline" disabled={running !== null} onClick={() => run([scenario])} aria-label={`${scenario.title} 실행`}>실행</Button></td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </>
  );
}
