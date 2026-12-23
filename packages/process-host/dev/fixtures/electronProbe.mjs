// 창 없는 Electron. utilityProcess와 MessageChannelMain을 하나씩 확인해 결과를 파일에 적는다.
import { app, MessageChannelMain, utilityProcess } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [name, dir] = process.argv.slice(-2);
app.setPath('userData', join(dir, 'user-data'));
const worker = join(import.meta.dirname, 'electronWorker.mjs');
const once = (target, event) => new Promise((resolve) => target.once(event, resolve));
const start = (role) => utilityProcess.fork(worker, [role], { serviceName: `시험 ${role}`, stdio: 'pipe' });

const probes = {
  async separate() {
    const child = start('echo');
    const answer = once(child, 'message');
    child.postMessage('안녕');
    const { text, pid } = await answer;
    child.kill();
    return { text, childPid: pid, appPid: process.pid };
  },
  async crash() {
    const child = start('crash');
    let output = '';
    child.stderr.on('data', (chunk) => (output += chunk));
    const closed = once(child.stderr, 'end');
    const code = await once(child, 'exit');
    await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 500))]);
    return { code, output, appAlive: true };
  },
  async direct() {
    const [asker, helper] = [start('asker'), start('helper')];
    const { port1, port2 } = new MessageChannelMain();
    const answer = once(asker, 'message');
    helper.postMessage('port', [port2]);
    asker.postMessage('port', [port1]);
    const result = await answer;
    asker.kill();
    helper.kill();
    return result;
  },
};

app
  .whenReady()
  .then(() => probes[name]())
  .then(
    (result) => ({ result }),
    (error) => ({ error: String(error?.stack ?? error) }),
  )
  .then((outcome) => {
    writeFileSync(join(dir, 'result.json'), JSON.stringify(outcome));
    app.exit(0);
  });
