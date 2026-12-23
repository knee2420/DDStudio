// 다른 프로그램을 띄우는 프로그램. 자신과 딸린 프로그램의 pid를 적고 계속 돈다
import { spawn } from 'node:child_process';

const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
console.log(JSON.stringify([process.pid, child.pid]));
setInterval(() => {}, 1000);
