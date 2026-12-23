import type { OutputLine } from './types';

const MAX_LINES = 200;
const MAX_LINE_LENGTH = 2_000;

/** 출력의 마지막 부분만 줄 단위로 기억한다. 많이 찍어도 메모리가 늘지 않는다. */
export function createOutputTail(onLine?: (line: OutputLine) => void) {
  let lines: OutputLine[] = [];
  const rest = { stdout: '', stderr: '' };
  const add = (source: OutputLine['source'], text: string) => {
    const line = { source, text: text.slice(0, MAX_LINE_LENGTH) };
    lines = [...lines, line].slice(-MAX_LINES);
    onLine?.(line);
  };
  return {
    push(source: OutputLine['source'], text: string) {
      const parts = (rest[source] + text).split(/\r?\n/);
      rest[source] = parts.pop()!.slice(-MAX_LINE_LENGTH);
      for (const part of parts) add(source, part);
    },
    /** 줄바꿈 없이 끝난 마지막 글까지 넣는다 */
    flush() {
      for (const source of ['stdout', 'stderr'] as const) {
        if (rest[source]) add(source, rest[source]);
        rest[source] = '';
      }
    },
    lines: (): readonly OutputLine[] => lines,
    text: (count = 20) => lines.slice(-count).map((line) => line.text).join('\n'),
  };
}
