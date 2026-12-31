import type { FileContent } from '../contract/types';
import { extension } from './paths';

export const isJsonPath = (path: string): boolean => ['json', 'outline'].includes(extension(path));

export interface JsonText {
  value: unknown;
  write(value: unknown): string;
  /** 읽고 그대로 다시 쓰면 원문과 같은지. 다르면 일부만 고칠 때 손대지 않은 곳의 모양이 바뀐다 */
  exact: boolean;
  /** 그 자리의 값이 시작하는 줄. 1부터 센다. exact가 아니면 알 수 없다 */
  lineOf(path: ReadonlyArray<string | number>): number | undefined;
}

/** 들여쓰기와 끝 줄바꿈을 기억해 같은 모양으로 다시 쓴다 */
export function readJson(text: FileContent): JsonText | null {
  if (typeof text !== 'string') return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const crlf = text.includes('\r\n');
  const plain = text.replaceAll('\r\n', '\n');
  const indent = /^[[{]\n([ \t]+)/.exec(plain)?.[1] ?? '';
  const tail = /\s*$/.exec(plain)![0];
  const write = (next: unknown) => {
    const result = JSON.stringify(next, null, indent) + tail;
    return crlf ? result.replaceAll('\n', '\r\n') : result;
  };
  const exact = write(value) === text;
  let lines: Map<string, number> | undefined;
  return { value, write, exact, lineOf: (path) => (exact ? (lines ??= linesIn(value, indent !== '')).get(JSON.stringify(path)) : undefined) };
}

/** write가 쓰는 모양에서 값마다 몇째 줄인지 */
function linesIn(root: unknown, broken: boolean): Map<string, number> {
  const found = new Map<string, number>();
  const step = broken ? 1 : 0;
  let line = 1;
  const visit = (value: unknown, path: ReadonlyArray<string | number>) => {
    found.set(JSON.stringify(path), line);
    if (typeof value !== 'object' || value === null) return;
    const inner: Array<readonly [string | number, unknown]> = Array.isArray(value) ? [...value.entries()] : Object.entries(value);
    for (const [key, child] of inner) {
      line += step;
      visit(child, [...path, key]);
    }
    if (inner.length > 0) line += step;
  };
  visit(root, []);
  return found;
}
