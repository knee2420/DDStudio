import { afterEach, expect, it } from 'vitest';
import { applyOperations } from '../../src/editor/common/editOperations';
import { readBlocks } from '../../src/editor/common/documentText';
import { watchMarkdownEngine, type EngineCall } from '../../src/editor/common/markdownEngine';
import type { IDisposable } from '../../src/base/common/lifecycle';
import { addToTool, tallyTool } from '../../src/platform/agentTasks/node/toolTally';

let watching: IDisposable | undefined;
afterEach(() => watching?.dispose());

it('문서 엔진을 부를 때마다 종류와 크기만 알린다. 그만 들으면 알리지 않는다', () => {
  const calls: EngineCall[] = [];
  watching = watchMarkdownEngine((call) => calls.push(call));
  const text = '비밀 매출은 40억이다.\n\n| 이름 | 값 |\n| --- | --- |\n| 하나 | 1 |\n';
  const [paragraph, table] = readBlocks('글.md', text);
  const next = applyOperations('글.md', text, [
    { op: 'editTable', nodeId: table!.nodeId, changes: [{ action: 'setCell', row: 1, col: 1, content: '2' }] },
    { op: 'setProperty', name: '상태', value: '끝' },
    { op: 'addFootnote', nodeId: paragraph!.nodeId, afterText: '40억', nth: 1, note: '근거', claimId: null, markIds: [] },
  ]);
  expect(next).toContain('40억[^1]');
  expect(new Set(calls.map(({ operation }) => operation))).toEqual(new Set(['read', 'table', 'properties', 'footnote']));
  expect(calls.find(({ operation }) => operation === 'read')).toEqual({ operation: 'read', durationMs: expect.any(Number), chars: text.length, blocks: 2 });
  expect(JSON.stringify(calls)).not.toMatch(/비밀|이름|상태/);
  const before = calls.length;
  watching.dispose();
  applyOperations('글.md', next, [{ op: 'setProperty', name: '상태', value: '새로' }]);
  expect(calls).toHaveLength(before);
});

it('함께 도는 도구가 쓴 것은 섞이지 않고, 도구 밖에서 쓴 것은 세지 않는다', async () => {
  const tallies = [new Map<string, number>(), new Map<string, number>()] as const;
  addToTool({ read: 100 });
  await Promise.all(
    tallies.map((tally, index) =>
      tallyTool(tally, async () => {
        addToTool({ read: index + 1 });
        await new Promise((resolve) => setTimeout(resolve, 5));
        addToTool({ read: index + 1 });
      }),
    ),
  );
  expect(tallies.map((tally) => tally.get('read'))).toEqual([2, 4]);
});
