import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (path: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), path, code);

it('규칙은 화면을 모르고, 화면은 앱을 모른다', async () => {
  expect(await probe('src/core/probe.ts', "import 'react';")).toHaveLength(1);
  for (const layer of ['contract', 'core', 'ui']) expect(await probe(`src/${layer}/probe.ts`, "import 'contracts';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '../ui/host';")).toHaveLength(1);
  expect(await probe('src/ui/probe.ts', "import 'node:fs';")).toHaveLength(1);
  expect(await probe('src/ui/probe.ts', "import '../core/bullets';")).toEqual([]);
});
