// 스레드에서 돌릴 계산들
import { threadId } from 'node:worker_threads';

const block = (ms) => {
  const end = Date.now() + ms;
  while (Date.now() < end);
};
export const where = (params) => (block(params?.ms ?? 0), { pid: process.pid, threadId });
export const forever = () => {
  for (;;);
};
export const memory = () => {
  const kept = [];
  for (;;) kept.push(new Array(1e6).fill(Math.random()));
};
export default where;
