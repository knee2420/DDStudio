// ACP CLI처럼 표준 입출력으로 한 줄에 JSON 하나씩 주고받는 프로그램
import { createInterface } from 'node:readline';

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result: `${method}: ${params}` }));
}
