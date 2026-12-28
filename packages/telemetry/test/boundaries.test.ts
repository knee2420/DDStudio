import { findCssViolations } from 'dev-book/css-rules';
import { probeBoundaries } from 'dev-book/eslint-probe';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import en from '../locales/en.json';
import ko from '../locales/ko.json';

const root = join(import.meta.dirname, '..');
const probe = (file: string, code: string) => probeBoundaries(root, file, code);

it('core는 남길 곳, 화면, Node를 모른다', async () => {
  expect(await probe('src/core/probe.ts', "import '../sinks/memorySink';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import 'node:fs';")).toHaveLength(1);
  expect(await probe('src/core/probe.ts', "import 'web-vitals';")).toHaveLength(1);
  expect(await probe('src/agent/probe.ts', "import '@google/adk';")).toHaveLength(1);
  expect(await probe('src/node/probe.ts', "import 'node:fs'; import '../core/telemetry';")).toEqual([]);
});
it('화면은 디자인 토큰만 쓰고, 문구는 두 언어에 모두 있다', () => {
  expect(findCssViolations(join(root, 'src/ui/traceView.css'))).toEqual([]);
  expect(Object.keys(en)).toEqual(Object.keys(ko));
});
