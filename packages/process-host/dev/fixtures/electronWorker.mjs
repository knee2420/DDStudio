const role = process.argv.at(-1);
const { parentPort } = process;

if (role === 'crash') throw new Error('페이지를 읽다가 실패했습니다');
if (role === 'echo') parentPort.on('message', ({ data }) => parentPort.postMessage({ text: data, pid: process.pid }));
if (role === 'helper') {
  parentPort.once('message', ({ ports: [port] }) => {
    port.on('message', ({ data }) => port.postMessage({ text: `${data} → 크롤러가 받음`, helperPid: process.pid }));
    port.start();
  });
}
if (role === 'asker') {
  parentPort.once('message', ({ ports: [port] }) => {
    port.on('message', ({ data }) => parentPort.postMessage({ ...data, askerPid: process.pid }));
    port.start();
    port.postMessage('에이전트가 부탁');
  });
}
