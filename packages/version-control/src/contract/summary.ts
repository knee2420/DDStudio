import type { Checkpoint, CheckpointSummary } from './types';

export function summaryOf({ files, ...checkpoint }: Checkpoint): CheckpointSummary {
  return { ...checkpoint, fileCount: Object.keys(files).length };
}
