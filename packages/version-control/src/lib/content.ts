import type { FileContent } from '../contract/types';

export const sameContent = (a: FileContent | null, b: FileContent | null): boolean => {
  if (a === null || b === null || typeof a === 'string' || typeof b === 'string') return a === b;
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
};
