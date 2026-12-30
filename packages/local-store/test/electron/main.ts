import { app } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA } from '../../dev/schema';
import { openLocalStore } from '../../src/node';

// scripts/electron-smoke.mjs가 묶어서 Electron main 프로세스로 띄운다. 결과는 파일로 넘긴다.
const dir = process.env['LOCAL_STORE_SMOKE_DIR']!;
app.setPath('userData', join(dir, 'user-data'));

async function check() {
  const options = { dbPath: join(dir, 'store.db'), backupDir: join(dir, 'backups'), ...SCHEMA };
  const first = await openLocalStore(options);
  await first.conversations.createSession({ id: 's1', title: 'electron' });
  await first.backup();
  await first.close();

  const second = await openLocalStore(options);
  const sessions = await second.conversations.listSessions();
  const { sqliteVersion, journalMode } = second.diagnostics.overview();
  await second.close();
  if (sessions[0]?.title !== 'electron') throw new Error('저장한 세션을 다시 읽지 못했습니다');
  return { electron: process.versions['electron'], node: process.versions.node, sqliteVersion, journalMode };
}

app
  .whenReady()
  .then(check)
  .then(
    (result) => ({ ok: true, ...result }),
    (error: unknown) => ({ ok: false, error: error instanceof Error ? error.stack : String(error) }),
  )
  .then((result) => {
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result));
    app.exit(result.ok ? 0 : 1);
  });
