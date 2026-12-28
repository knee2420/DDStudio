import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (file: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), file, code);

it('core는 provider와 바깥 라이브러리를 모르고, provider끼리도 서로 모른다', async () => {
  expect(await probe('src/core/probe.ts', "import '../providers/fixed';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import 'jose';")).toHaveLength(1);
  expect(await probe('src/providers/fixed/probe.ts', "import '../signed';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '../contract/catalog';")).toEqual([]);
});
