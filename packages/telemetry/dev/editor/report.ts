import { buildTraces, percentile, type MetricRecord, type SpanNode, type SpanRecord, type TelemetryRecord } from '../../src/index';

export type Action = 'document.open' | 'edit.type' | 'edit.move';

/** 잰 이름을 사람의 말로. 여기 적은 차례대로 보인다 */
const LABELS: Readonly<Record<Action, Readonly<Record<string, string>>>> = {
  'document.open': {
    'markdown.prepare': 'Markdown 변환기 만들기',
    'editor.schema': '블록 종류 준비',
    'markdown.parse': 'Markdown 읽기',
    'editor.create': '편집기 만들기 (나머지)',
    'editor.mount': '문서를 화면에 붙이기',
    'react.render': 'React가 처음 그리기 (나머지)',
    'react.ready': '준비된 뒤 다시 그리기',
    'screen.paint': '자리 잡고 칠하기',
  },
  'edit.type': {
    'editor.update': '편집기가 화면의 글 바꾸기',
    'markdown.serialize': '문서 전체를 Markdown으로 바꾸기',
    'editor.dispatch': '고친 것 적용하기 (나머지)',
    'react.render': 'React가 다시 그리기',
    'screen.paint': '자리 잡고 칠하기',
  },
  'edit.move': {
    'editor.update': '편집기가 커서 옮기기',
    'editor.dispatch': '고른 자리 적용하기 (나머지)',
    'react.render': 'React가 다시 그리기',
    'screen.paint': '자리 잡고 칠하기',
  },
};

export interface Row {
  name: string;
  label: string;
  /** 문서 길이마다의 가운데값(ms) */
  medians: number[];
}
export interface Column {
  blocks: number;
  /** 잰 횟수 */
  count: number;
  medianMs: number;
  slowestMs: number;
}
export interface ActionReport {
  action: Action;
  columns: Column[];
  rows: Row[];
}

/** 코드를 데우는 데 쓴 것과 문서마다 처음 넣은 글자는 뺀다 */
const isCounted = ({ attributes }: Pick<TelemetryRecord, 'attributes'>) => attributes['warmup'] !== true;

/** 구간마다 안쪽을 뺀 시간. 모두 더하면 전체가 된다 */
function ownTimes(root: SpanNode): Map<string, number> {
  const times = new Map<string, number>();
  const add = ({ span, ownMs, children }: SpanNode) => {
    times.set(span.name, (times.get(span.name) ?? 0) + ownMs);
    children.forEach(add);
  };
  add(root);
  return times;
}

export function reportOf(records: readonly TelemetryRecord[], action: Action): ActionReport {
  const roots = buildTraces(records).flatMap(({ roots }) => roots).filter(({ span }) => span.name === action && isCounted(span) && span.status === 'ok');
  const sizes = [...new Set(roots.map(({ span }) => Number(span.attributes['blocks'])))].sort((a, b) => a - b);
  const groups = sizes.map((blocks) => roots.filter(({ span }) => span.attributes['blocks'] === blocks));
  const parts = groups.map((group) => group.map(ownTimes));
  return {
    action,
    columns: groups.map((group, i) => {
      const times = group.map(({ span }) => span.durationMs);
      return { blocks: sizes[i]!, count: group.length, medianMs: percentile(times, 0.5), slowestMs: percentile(times, 1) };
    }),
    rows: Object.entries({ ...LABELS[action], [action]: '그 밖' }).map(([name, label]) => ({ name, label, medians: parts.map((group) => percentile(group.map((times) => times.get(name) ?? 0), 0.5)) })),
  };
}

/** 이보다 짧은 것은 잴 때마다 흔들리는 폭이 더 커서 늘어난 배수를 말할 수 없다 */
const TOO_SHORT_MS = 2;

export interface Growth {
  /** 시간이 몇 배 늘었는지 */
  time: number;
  /** 길이보다 눈에 띄게 빨리 늘어난다. 두 배 길어질 때 네 배가 되면 더 긴 문서에서 못 쓰게 된다 */
  isSteep: boolean;
}

/** 긴 두 문서를 견준다. 짧은 문서는 길이와 상관없는 시간이 대부분이라 늘어나는 것을 가린다 */
export function growthOf(columns: readonly Pick<Column, 'blocks'>[], values: readonly number[]): Growth | null {
  const [before, after] = values.slice(-2);
  const [short, long] = columns.slice(-2);
  if (!short || !long || !before || !after || before < TOO_SHORT_MS || after < TOO_SHORT_MS) return null;
  const length = long.blocks / short.blocks;
  const time = after / before;
  return { time, isSteep: Math.log(time) / Math.log(length) > 1.3 };
}

export interface CommitRow {
  part: string;
  /** 한 번 할 때마다 다시 그린 횟수와 시간 */
  times: number;
  ms: number;
}

/** 그 일을 한 번 할 때마다 화면의 각 부분을 React가 얼마나 다시 그렸는지. 가장 긴 문서에서 */
export function commitsOf(records: readonly TelemetryRecord[], report: ActionReport): CommitRow[] {
  const longest = report.columns.at(-1);
  if (!longest) return [];
  const commits = records.filter((record): record is MetricRecord => record.kind === 'metric' && record.name === 'react.commit' && isCounted(record) && record.attributes['during'] === report.action && record.attributes['blocks'] === longest.blocks);
  return [...new Set(commits.map(({ attributes }) => String(attributes['part'])))]
    .map((part) => {
      const own = commits.filter(({ attributes }) => attributes['part'] === part);
      return { part, times: own.length / longest.count, ms: own.reduce((sum, { value }) => sum + value, 0) / longest.count };
    })
    .sort((a, b) => b.ms - a.ms);
}

/** 맨 처음 연 것. 코드가 아직 데워지지 않아 앱을 켜고 처음 문서를 열 때와 가깝다 */
export const coldOpenMs = (records: readonly TelemetryRecord[]): number | null =>
  records.find((record): record is SpanRecord => record.kind === 'span' && record.name === 'document.open' && !isCounted(record) && record.status === 'ok')?.durationMs ?? null;
