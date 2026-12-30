import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (code: string) => probeBoundaries(join(import.meta.dirname, '..'), 'src/core/probe.ts', code);

it('화면과 본체에서 똑같이 쓰도록 외부 모듈과 Node 모듈을 막는다', async () => {
  expect(await probe("import 'node:fs';")).toHaveLength(1);
  expect(await probe("import 'react';")).toHaveLength(1);
  expect(await probe("import 'contracts';")).toHaveLength(1);
  expect(await probe("import '../contract/types';")).toEqual([]);
});
