import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { useCallback, useEffect, useState } from 'react';
import { STORE_TABLES, type StoreOverview, type StoreTable } from '../../src/index';
import type { StorePageMeta } from '../page';
import { sandbox } from '../sandboxClient';

function Inspector({ log }: { log: (msg: string) => void }) {
  const [table, setTable] = useState<StoreTable>('sessions');
  const [overview, setOverview] = useState<StoreOverview | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [nextOverview, nextTable] = await Promise.all([sandbox.overview(), sandbox.table(table)]);
    setOverview(nextOverview);
    setRows(nextTable.rows);
  }, [table]);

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

  const columns = Object.keys(rows[0] ?? {});
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {overview && (
        <div className="ls-row" data-testid="overview">
          <Badge variant="success">SQLite {overview.sqliteVersion}</Badge>
          <Badge variant="outline">journal: {overview.journalMode}</Badge>
          <Badge variant="outline">외래 키: {overview.foreignKeys ? '켜짐' : '꺼짐'}</Badge>
          <Badge variant="outline">{Math.round(overview.sizeBytes / 1024)} KB</Badge>
          <Badge variant="accent">{overview.appliedMigrations.join(', ')}</Badge>
        </div>
      )}
      <div className="ls-row">
        <Button size="sm" variant="primary" onClick={() => void run(async () => `추가: ${(await sandbox.addSample()).title}`)}>
          샘플 대화 추가
        </Button>
        <Button size="sm" variant="outline" onClick={() => void run(async () => `백업: ${(await sandbox.backup()).file}`)}>
          백업
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void run(async () => {
              await sandbox.reset();
              return '샌드박스 DB를 초기화했습니다';
            })
          }
        >
          초기화
        </Button>
      </div>
      <div className="ls-row" role="group" aria-label="테이블 선택">
        {STORE_TABLES.map((name) => (
          <Button
            key={name}
            size="sm"
            variant={name === table ? 'primary' : 'ghost'}
            aria-pressed={name === table}
            onClick={() => setTable(name)}
          >
            {name} ({overview?.rowCounts[name] ?? 0})
          </Button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p>저장된 행이 없습니다.</p>
      ) : (
        <div className="ls-table-scroll">
          <table className="ls-spec-table" data-testid="rows">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
                {table === 'sessions' && <th>동작</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={String(row.id ?? i)}>
                  {columns.map((c) => (
                    <td key={c}>
                      <code>{String(row[c])}</code>
                    </td>
                  ))}
                  {table === 'sessions' && (
                    <td>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() =>
                          void run(async () => {
                            await sandbox.deleteSession(String(row.id));
                            return `삭제: ${String(row.title)}`;
                          })
                        }
                      >
                        삭제
                      </Button>
                    </td>
                  )}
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
  group: 'sandbox',
  order: 1,
  title: 'DB Inspector',
  badge: 'live',
  exportPath: "import { openLocalStore } from 'local-store/node';",
  description: '실제 SQLite 파일(.sandbox/store.db)을 openLocalStore로 열어 조회합니다. 세션을 지우면 메시지도 함께 지워집니다.',
  spec: [
    { name: 'openLocalStore', type: '({ dbPath, backupDir }) => Promise<LocalStore>', description: 'DB를 열고 밀린 마이그레이션을 마친다' },
    { name: 'conversations', type: 'ConversationRepo', description: '대화 세션과 메시지 저장·조회' },
    { name: 'diagnostics', type: 'StoreDiagnostics', description: '진단 화면용 읽기 전용 조회' },
    { name: 'backup', type: '() => Promise<string>', description: '백업을 만들고 무결성 검사까지 한다' },
  ],
  render: (log) => <Inspector log={log} />,
};

export default page;
