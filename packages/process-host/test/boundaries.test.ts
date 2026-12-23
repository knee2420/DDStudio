import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (file: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), file, code);

it('통신 라이브러리와 Node는 adapter만 쓴다', async () => {
  expect(await probe('src/core/probe.ts', "import 'vscode-jsonrpc/node';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import 'node:child_process';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '../adapter/killTree';")).toHaveLength(1);
  expect(await probe('src/adapter/probe.ts', "import 'vscode-jsonrpc/node'; import '../core/protocol';")).toEqual([]);
});
