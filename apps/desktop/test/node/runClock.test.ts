import { expect, it } from 'vitest';
import { splitTime } from '../../src/platform/agentTasks/common/runClock';

it('걸린 시간을 겹치지 않게 나누고, 아무도 일하지 않은 틈을 찾는다', () => {
  const { ms, gaps } = splitTime(
    [
      { kind: 'model', from: 100, to: 400 },
      { kind: 'connect', from: 100, to: 200 },
      { kind: 'tool', from: 450, to: 900 },
      { kind: 'tool', from: 500, to: 700 },
      { kind: 'asking', from: 600, to: 800 },
      { kind: 'model', from: 900, to: 1_200 },
    ],
    0,
    1_000,
  );
  expect(ms).toEqual({ connect: 100, model: 300, tool: 250, asking: 200, idle: 150 });
  expect(gaps).toEqual([{ after: 'start', before: 'connect', ms: 100 }, { after: 'model', before: 'tool', ms: 50 }]);
});
it('아무 일도 없었으면 모두 틈이다', () => {
  expect(splitTime([], 0, 10)).toEqual({ ms: { connect: 0, model: 0, tool: 0, asking: 0, idle: 10 }, gaps: [{ after: 'start', before: 'end', ms: 10 }] });
});
