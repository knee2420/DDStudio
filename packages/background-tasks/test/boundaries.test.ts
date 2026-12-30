import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (code: string) => probeBoundaries(join(import.meta.dirname, '..'), 'src/core/probe.ts', code);

it('코어는 Node도 다른 패키지도 모른다', async () => {
  expect(await probe("import 'node:fs';")).toHaveLength(1);
  expect(await probe("import 'process-host';")).toHaveLength(1);
  expect(await probe("import './records';")).toEqual([]);
});
