import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (code: string) => probeBoundaries(join(import.meta.dirname, '..'), 'src/schema/probe.ts', code);

it('zod만 쓸 수 있다', async () => {
  expect(await probe("import { z } from 'zod'; z;")).toEqual([]);
  expect(await probe("import fs from 'node:fs'; fs;")).toHaveLength(1);
  expect(await probe("import React from 'react'; React;")).toHaveLength(1);
});
