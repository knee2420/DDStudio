import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (file: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), file, code);

it('코어는 Node도 Electron도 요청하는 쪽도 모른다', async () => {
  expect(await probe('src/core/probe.ts', "import 'node:fs';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import 'electron';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '../net/publicAddress';")).toHaveLength(1);
  expect(await probe('src/electron/probe.ts', "import '../net/publicAddress';")).toEqual([]);
});
