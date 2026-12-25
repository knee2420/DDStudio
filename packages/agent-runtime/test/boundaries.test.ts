import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const probe = (file: string, code: string) => probeBoundaries(join(import.meta.dirname, '..'), file, code);

it('core와 내부 모듈은 provider를 모르고 provider끼리도 서로 모른다', async () => {
  expect(await probe('src/core/probe.ts', "import '../providers/scripted/index';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '@google/adk';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import '@agentclientprotocol/sdk';")).toHaveLength(1);
  expect(await probe('src/orchestration/probe.ts', "import '../providers/acp/index';")).toHaveLength(1);
  expect(await probe('src/providers/scripted/probe.ts', "import '../google-adk/index';")).toHaveLength(1);
  expect(await probe('src/providers/acp/probe.ts', "import '../google-adk/index';")).toHaveLength(1);
  expect(await probe('src/providers/scripted/probe.ts', "import './index'; import '../../contract/types';")).toEqual([]);
});
