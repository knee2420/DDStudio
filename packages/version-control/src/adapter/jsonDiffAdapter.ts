import microdiff from 'microdiff';
import type { JsonDiffEntry, JsonDiffResult } from '../core/types';

function formatJsonPath(segments: Array<string | number>): string {
  return segments.reduce<string>((acc, seg) => {
    if (typeof seg === 'number') return `${acc}[${seg}]`;
    return acc ? `${acc}.${seg}` : seg;
  }, '');
}

export function computeJsonDiff(
  before: Record<string, unknown> | unknown[],
  after: Record<string, unknown> | unknown[],
): JsonDiffResult {
  const diffs = microdiff(before, after);
  const entries: JsonDiffEntry[] = diffs.map((d) => {
    const path = formatJsonPath(d.path);
    if (d.type === 'CREATE') {
      return { type: 'CREATE', path, value: d.value };
    }
    if (d.type === 'REMOVE') {
      return { type: 'REMOVE', path, oldValue: d.oldValue };
    }
    return { type: 'CHANGE', path, oldValue: d.oldValue, value: d.value };
  });

  return { kind: 'json', entries };
}
