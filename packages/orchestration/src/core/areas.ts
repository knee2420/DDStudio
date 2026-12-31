import type { Area, Change } from './types';

/** 바르지 않은 경로면 null. 밖으로 나가는 경로(..)는 받지 않는다 */
export function partsOf(path: string): string[] | null {
  const parts = path.replaceAll('\\', '/').split('/').filter((part) => part !== '' && part !== '.');
  return parts.includes('..') || path.includes('\0') ? null : parts;
}

/** 견줄 때 쓰는 모양. 대소문자를 가리지 않는 디스크가 많아 같은 이름으로 본다 */
const keyOf = (path: string): string => {
  const parts = partsOf(path);
  if (!parts) throw new Error(`바르지 않은 경로: ${path}`);
  return parts.map((part) => `${part.normalize('NFC').toLowerCase()}/`).join('');
};

/** outer가 inner를 담거나 같은지 */
export const covers = (outer: string, inner: string): boolean => keyOf(inner).startsWith(keyOf(outer));

/** 어느 한쪽이 다른 쪽을 담는지 */
export const touches = (a: string, b: string): boolean => covers(a, b) || covers(b, a);

export interface Claim {
  reads: readonly string[];
  writes: readonly Area[];
}

/** 함께 돌면 안 되는지. 안의 것을 고치기만 하는 것끼리는 함께 돌고, 합칠 때 본다 */
export function clashes(a: Claim, b: Claim): boolean {
  const blocks = (one: Claim, other: Claim) =>
    one.writes.some(({ path, mode }) => mode === 'whole' && (other.writes.some((area) => touches(path, area.path)) || other.reads.some((read) => touches(path, read))));
  return blocks(a, b) || blocks(b, a);
}

const holds = (areas: readonly Area[], path: string, whole: boolean) => areas.some((area) => (!whole || area.mode === 'whole') && covers(area.path, path));

export const isWithin = (areas: readonly Area[], area: Area): boolean => holds(areas, area.path, area.mode === 'whole');

/** 맡은 자리 밖을 고친 것 */
export function outside(changes: readonly Change[], areas: readonly Area[]): Change[] {
  return changes.filter((change) => {
    const whole = change.folder === true && change.type !== 'write';
    if (partsOf(change.path) === null || !holds(areas, change.path, whole)) return true;
    return change.type === 'move' && (partsOf(change.to) === null || !holds(areas, change.to, false));
  });
}
