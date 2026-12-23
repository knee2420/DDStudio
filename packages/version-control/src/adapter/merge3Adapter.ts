import { diff3Merge } from 'node-diff3';
import type { Merge3Result, MergeConflictHunk } from '../core/types';

export function computeMerge3(local: string, base: string, external: string): Merge3Result {
  const localLines = local.split(/\r?\n/);
  const baseLines = base.split(/\r?\n/);
  const externalLines = external.split(/\r?\n/);

  const regions = diff3Merge(localLines, baseLines, externalLines, {
    excludeFalseConflicts: true,
  });

  const mergedLines: string[] = [];
  const conflicts: MergeConflictHunk[] = [];
  let conflictIdx = 1;

  for (const region of regions) {
    if (region.ok) {
      mergedLines.push(...region.ok);
    } else if (region.conflict) {
      const id = `conflict-${conflictIdx++}`;
      conflicts.push({
        id,
        local: region.conflict.a,
        base: region.conflict.o,
        external: region.conflict.b,
      });
      mergedLines.push('<<<<<<< LOCAL');
      mergedLines.push(...region.conflict.a);
      mergedLines.push('||||||| BASE');
      mergedLines.push(...region.conflict.o);
      mergedLines.push('======= EXTERNAL');
      mergedLines.push(...region.conflict.b);
      mergedLines.push('>>>>>>>');
    }
  }

  return {
    kind: 'conflict',
    hasConflicts: conflicts.length > 0,
    mergedText: mergedLines.join('\n'),
    conflicts,
  };
}
