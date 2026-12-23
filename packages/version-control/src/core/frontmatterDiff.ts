import type { PropertiesDiffResult, PropertyDiffEntry } from './types';

function valueType(v: unknown): string {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  return typeof v;
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * 경량 YAML Frontmatter 파서(키-값 / 단일 라인 배열 / 단순 리스트).
 * 외부 YAML 패키지 없이 core 층에서 속성 테이블 Diff를 지원한다.
 */
export function parseSimpleFrontmatter(markdown: string): Record<string, unknown> {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return {};
  const result: Record<string, unknown> = {};
  const lines = match[1].split(/\r?\n/);
  let currentListKey: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('- ') && currentListKey) {
      const list = (result[currentListKey] as unknown[]) ?? [];
      list.push(parseScalar(trimmed.slice(2).trim()));
      result[currentListKey] = list;
      continue;
    }

    const kv = trimmed.match(/^([A-Za-z0-9_가-힣-]+)\s*:\s*(.*)$/);
    if (!kv) {
      currentListKey = null;
      continue;
    }
    const [, key, rawVal] = kv;
    if (rawVal === '') {
      result[key] = [];
      currentListKey = key;
    } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      currentListKey = null;
      const inner = rawVal.slice(1, -1).trim();
      result[key] = inner ? inner.split(',').map((s) => parseScalar(s.trim())) : [];
    } else {
      currentListKey = null;
      result[key] = parseScalar(rawVal);
    }
  }
  return result;
}

function parseScalar(raw: string): string | number | boolean | null {
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1);
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

export function diffProperties(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): PropertiesDiffResult {
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
  const entries: PropertyDiffEntry[] = [];

  for (const key of keys) {
    const hasOld = key in before;
    const hasNew = key in after;
    if (!hasOld && hasNew) {
      entries.push({ key, kind: 'added', newValue: after[key] });
    } else if (hasOld && !hasNew) {
      entries.push({ key, kind: 'removed', oldValue: before[key] });
    } else if (!stableEqual(before[key], after[key])) {
      const sameType = valueType(before[key]) === valueType(after[key]);
      entries.push({
        key,
        kind: sameType ? 'changed' : 'type_changed',
        oldValue: before[key],
        newValue: after[key],
      });
    }
  }

  return { kind: 'properties', entries };
}

export function diffFrontmatter(beforeMarkdown: string, afterMarkdown: string): PropertiesDiffResult {
  return diffProperties(parseSimpleFrontmatter(beforeMarkdown), parseSimpleFrontmatter(afterMarkdown));
}
