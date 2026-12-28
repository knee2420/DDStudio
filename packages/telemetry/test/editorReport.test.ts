import { contribExtensions, parseMarkdown } from 'editor-blocknote';
import { describe, expect, it } from 'vitest';
import { makeDocument } from '../dev/editor/documents';
import { coldOpenMs, commitsOf, growthOf, reportOf } from '../dev/editor/report';
import type { SpanRecord, TelemetryRecord } from '../src/index';

let count = 0;
const span = (name: string, at: number, durationMs: number, attributes = {}, parent?: SpanRecord): SpanRecord => ({ kind: 'span', service: '편집기', scope: 'telemetry', name, at, durationMs, traceId: parent?.traceId ?? `t${++count}`, spanId: `s${++count}`, parentId: parent?.spanId ?? null, status: 'ok', error: null, attributes, events: [] });
/** 문서 열기 하나. 만들기 40 안에 읽기 30, 칠하기 10, 나머지 5 */
const opening = (blocks: number, times: number, extra = {}) => {
  const open = span('document.open', 0, 55 * times, { blocks, warmup: false, ...extra });
  const create = span('editor.create', 0, 40 * times, {}, open);
  return [open, create, span('markdown.parse', 5 * times, 30 * times, {}, create), span('screen.paint', 40 * times, 10 * times, {}, open)];
};
const commit = (part: string, value: number, extra = {}): TelemetryRecord => ({ kind: 'metric', service: '편집기', name: 'react.commit', at: 0, value, unit: 'ms', attributes: { part, during: 'document.open', blocks: 400, warmup: false, ...extra } });

describe('makeDocument', () => {
  it.each([['mixed', 1], ['mixed', 57], ['text', 40]] as const)('%s 문서는 편집기에서 꼭 %d블록이 된다', (kind, blocks) => {
    const found = JSON.stringify(parseMarkdown(makeDocument(kind, blocks), contribExtensions())).match(/"type":"blockContainer"/g);
    expect(found!.length).toBe(blocks);
  });
});

describe('reportOf', () => {
  it('안쪽을 뺀 시간을 길이별로 내고, 모두 더하면 전체가 된다', () => {
    const report = reportOf([...opening(400, 4), ...opening(100, 1)], 'document.open');
    expect(report.columns).toEqual([{ blocks: 100, count: 1, medianMs: 55, slowestMs: 55 }, { blocks: 400, count: 1, medianMs: 220, slowestMs: 220 }]);
    const of = (name: string) => report.rows.find((row) => row.name === name)!.medians;
    expect([of('markdown.parse'), of('editor.create'), of('screen.paint'), of('document.open')]).toEqual([[30, 120], [10, 40], [10, 40], [5, 20]]);
    expect(report.rows.reduce((sum, { medians }) => sum + medians[1]!, 0)).toBe(220);
  });

  it('코드를 데우는 데 쓴 것은 빼고 맨 처음 연 시간으로만 보인다', () => {
    const records = [...opening(100, 9, { warmup: true }), ...opening(100, 1)];
    expect(reportOf(records, 'document.open').columns).toMatchObject([{ count: 1, medianMs: 55 }]);
    expect(coldOpenMs(records)).toBe(495);
  });
});

it('growthOf: 긴 두 문서를 견주고, 너무 짧은 것은 말하지 않는다', () => {
  const columns = [{ blocks: 100 }, { blocks: 500 }, { blocks: 2000 }];
  expect(growthOf(columns, [90, 100, 400])).toEqual({ time: 4, isSteep: false });
  expect(growthOf(columns, [6, 100, 1600])).toEqual({ time: 16, isSteep: true });
  expect(growthOf(columns, [0.1, 0.4, 1.6])).toBeNull();
  expect(growthOf([{ blocks: 100 }], [50])).toBeNull();
});

it('commitsOf: 한 번 할 때마다 다시 그린 횟수를 가장 긴 문서에서 센다', () => {
  const records = [...opening(400, 1), ...opening(400, 1), commit('본문', 30), commit('본문', 10), commit('목차', 2), commit('본문', 99, { blocks: 100 }), commit('본문', 99, { warmup: true })];
  expect(commitsOf(records, reportOf(records, 'document.open'))).toEqual([{ part: '본문', times: 1, ms: 20 }, { part: '목차', times: 0.5, ms: 1 }]);
});
