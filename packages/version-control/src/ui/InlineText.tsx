import { useMemo } from 'react';
import type { DiffTools } from '../contract/types';

/** 글 안에서 바뀐 낱말만 칠한다 */
export function InlineText({ before, after, inline }: { before: string; after: string; inline: DiffTools['inline'] }) {
  const spans = useMemo(() => inline(before, after), [before, after, inline]);
  return (
    <span className="dd-vc-inline">
      {spans.map(({ kind, text }, i) => (kind === 'added' ? <ins key={i}>{text}</ins> : kind === 'removed' ? <del key={i}>{text}</del> : text))}
    </span>
  );
}
