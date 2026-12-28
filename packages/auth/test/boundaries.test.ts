import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (file: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), file, code);

it('core는 로그인 방식과 Node를 모르고, 방식끼리도 서로 모른다', async () => {
  expect(await probe('src/core/probe.ts', "import '../providers/local';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import 'node:http';")).toHaveLength(1);
  expect(await probe('src/providers/oidc/probe.ts', "import '../../node/loopback';")).toHaveLength(1);
  expect(await probe('src/providers/oidc/probe.ts', "import '../local';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '../contract/provider';")).toEqual([]);
});
