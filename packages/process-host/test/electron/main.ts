import { app, MessageChannelMain, utilityProcess } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { electronProcess } from '../../src/electron';
import { createProcessHost, type ProcessState } from '../../src/index';

const dir = process.env['SMOKE_DIR']!;
app.setPath('userData', join(dir, 'user-data'));

async function check() {
  const host = createProcessHost({
    launch: electronProcess({ electron: { utilityProcess, MessageChannelMain }, modulePath: join(import.meta.dirname, 'worker.mjs') }),
    restart: { baseDelayMs: 20 },
  });
  const states: ProcessState[] = [];
  host.onStatusChange((s) => states.push(s.state));
  await host.start();
  const echo = await host.request('echo', { 한글: 1 });
  const cancelled = await host.request('slow', { ms: 60_000 }, { timeoutMs: 50 }).catch((e: { code: string }) => e.code);
  const crashed = await host.request('crash').catch((e: { code: string }) => e.code);
  await host.start();
  const again = await host.request('echo', 2);
  await host.stop();
  const result = { echo, cancelled, crashed, again, states: states.join('>') };
  const expected = { echo: { 한글: 1 }, cancelled: 'timeout', crashed: 'process_exited', again: 2, states: 'starting>running>restarting>running>stopping>stopped' };
  if (JSON.stringify(result) !== JSON.stringify(expected)) throw new Error(JSON.stringify(result));
  return { electron: process.versions['electron'], ...result };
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
