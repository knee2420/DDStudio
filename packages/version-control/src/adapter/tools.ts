import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { createTwoFilesPatch, diffArrays, diffWordsWithSpace } from 'diff';
import { diff3Merge } from 'node-diff3';
import { parse } from 'yaml';
import type { AlignedPairs, DiffTools, InlineSpan } from '../contract/types';

/** 이보다 많이 다르면 견주는 뜻이 없고 오래 걸린다 */
const MAX_EDITS = 6000;

export const diffTools: DiffTools = {
  align(before, after) {
    const pairs: AlignedPairs = [];
    let [i, j] = [0, 0];
    for (const part of diffArrays([...before], [...after], { maxEditLength: MAX_EDITS }) ?? []) {
      const count = part.value.length;
      if (part.removed) i += count;
      else if (part.added) j += count;
      else for (let n = 0; n < count; n += 1) pairs.push([i++, j++]);
    }
    return pairs;
  },

  inline(before, after) {
    const parts = diffWordsWithSpace(before, after, { maxEditLength: 2000 });
    const replaced: InlineSpan[] = [{ kind: 'removed' as const, text: before }, { kind: 'added' as const, text: after }].filter((span) => span.text !== '');
    if (!parts) return replaced;
    return tidy(parts.map((part) => ({ kind: part.added ? 'added' : part.removed ? 'removed' : 'same', text: part.value })), replaced);
  },

  parseYaml(text) {
    try {
      const value: unknown = parse(text);
      return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  },

  hash: (content) => bytesToHex(sha256(typeof content === 'string' ? new TextEncoder().encode(content) : content)),

  merge: (local, base, external) =>
    diff3Merge(local, base, external, { excludeFalseConflicts: true }).map((region) =>
      region.ok ? { same: region.ok } : { local: region.conflict!.a, base: region.conflict!.o, external: region.conflict!.b },
    ),
};

/** 한두 글자만 같아 잘게 부서진 곳을 묶는다. 거의 다 바뀌었으면 통째로 바뀐 것으로 본다 */
function tidy(spans: InlineSpan[], replaced: InlineSpan[]): InlineSpan[] {
  const length = (kind: InlineSpan['kind']) => spans.filter((span) => span.kind === kind).reduce((sum, span) => sum + span.text.trim().length, 0);
  if (length('same') < Math.max(length('added'), length('removed')) * 0.4) return replaced;

  const result: InlineSpan[] = [];
  let [removed, added] = ['', ''];
  const flush = () => {
    if (removed) result.push({ kind: 'removed', text: removed });
    if (added) result.push({ kind: 'added', text: added });
    [removed, added] = ['', ''];
  };
  spans.forEach((span, i) => {
    if (span.kind === 'removed') removed += span.text;
    else if (span.kind === 'added') added += span.text;
    else if (removed && added && i < spans.length - 1 && span.text.trim().length <= 1 && !span.text.includes('\n')) {
      removed += span.text;
      added += span.text;
    } else {
      flush();
      result.push(span);
    }
  });
  flush();
  return result;
}

/** 다른 도구에 넘길 수 있는 표준 patch 글 */
export const createPatch = (oldPath: string, path: string, before: string, after: string): string => createTwoFilesPatch(oldPath, path, before, after);
