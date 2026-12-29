import type { MirrorPlace, MirrorResult } from '../contract/types';

/** 마지막으로 맞춘 글(base)과 견주어, 바뀐 글을 나머지로 퍼뜨릴지 정한다 */
export function spreadMirror(base: string, places: readonly MirrorPlace[]): MirrorResult {
  const changed = new Map<string, string[]>();
  for (const { id, text } of places) if (text !== base) changed.set(text, [...(changed.get(text) ?? []), id]);
  if (changed.size === 0) return { kind: 'same' };
  if (changed.size > 1) return { kind: 'conflict', texts: [...changed].map(([text, ids]) => ({ text, ids })) };
  const [text] = changed.keys();
  return { kind: 'spread', text: text!, to: places.filter((place) => place.text !== text).map(({ id }) => id) };
}
