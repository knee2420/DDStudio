import { createPatch, diffLines, diffWordsWithSpace } from 'diff';
import type { InlineDiffSpan, TextDiffChunk, TextDiffResult } from '../core/types';

export interface TextDiffOptions {
  ignoreWhitespace?: boolean;
}

export function computeTextDiff(before: string, after: string, options: TextDiffOptions = {}): TextDiffResult {
  const lineParts = diffLines(before, after, {
    ignoreWhitespace: options.ignoreWhitespace,
  });

  const lines: TextDiffChunk[] = [];
  let addedLines = 0;
  let removedLines = 0;

  for (const part of lineParts) {
    const kind = part.added ? 'added' : part.removed ? 'removed' : 'equal';
    const count = part.count ?? part.value.split('\n').length;
    if (part.added) addedLines += count;
    if (part.removed) removedLines += count;
    lines.push({ kind, value: part.value, lineCount: count });
  }

  const wordParts = diffWordsWithSpace(before, after);
  const inlineWords: InlineDiffSpan[] = wordParts.map((part) => ({
    kind: part.added ? 'added' : part.removed ? 'removed' : 'equal',
    value: part.value,
  }));

  return {
    kind: 'text',
    lines,
    inlineWords,
    stats: { addedLines, removedLines },
  };
}

export function createUnifiedPatch(path: string, before: string, after: string): string {
  return createPatch(path, before, after);
}
