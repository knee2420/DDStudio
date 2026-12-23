import Database from 'better-sqlite3';
import { app } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElectronUpdatePort } from '../../src/update/electron';
import { createUpdateController } from '../../src/update/index';

// scripts/pack-smoke.mjs가 패키징해서 실행한다. 설치된 앱과 같은 조건(asar, fuse)이다.
const dir = process.env['SMOKE_DIR']!;
app.setPath('userData', join(dir, 'user-data'));

async function check() {
  const db = new Database(join(dir, 'app.db'));
  const { version: sqlite } = db.prepare('select sqlite_version() as version').get() as { version: string };
  db.close();

  const updates = createUpdateController(createElectronUpdatePort({ feedUrl: process.env['SMOKE_FEED']! }));
  await updates.check();
  const found = updates.getState();
  await updates.download();
  const downloaded = updates.getState();
  if (found.step !== 'available' || downloaded.step !== 'ready') throw new Error(JSON.stringify({ found, downloaded }));
  return { packaged: app.isPackaged, inAsar: import.meta.dirname.includes('app.asar'), sqlite, found, downloaded };
}

app
  .whenReady()
  .then(check)
  .then(
    (result) => ({ ok: result.packaged && result.inAsar, ...result }),
    (error: unknown) => ({ ok: false, error: error instanceof Error ? error.stack : String(error) }),
  )
  .then((result) => {
    writeFileSync(join(dir, 'result.json'), JSON.stringify(result));
    app.exit(result.ok ? 0 : 1);
  });
