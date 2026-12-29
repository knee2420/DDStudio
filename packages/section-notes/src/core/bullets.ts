/** 지침의 한 줄 */
export interface Bullet {
  id: string;
  depth: number;
  text: string;
  /** 아래 줄을 접었는지. 저장하지 않는다 */
  isFolded: boolean;
}
export const MAX_DEPTH = 5;
const clamp = (depth: number, max = MAX_DEPTH): number => Math.max(0, Math.min(max, depth));

let last = 0;
export const createBullet = (text = '', depth = 0): Bullet => ({ id: `bullet-${(last += 1)}`, depth, text, isFolded: false });

/** 늘 하나는 있다 */
export function readBullets(text: string): Bullet[] {
  if (text.trim() === '') return [createBullet()];
  return text.split('\n').map((line) => {
    const [indent = ''] = /^[ \t]*/.exec(line)!;
    return createBullet(line.slice(indent.length).replace(/^[-*•]\s*(?:\[[ xX]\]\s*)?/, ''), clamp(Math.floor(indent.replaceAll('\t', '  ').length / 2)));
  });
}
/** 비어 있기만 하면 빈 글이다 */
export const writeBullets = (bullets: readonly Bullet[]): string => (bullets.every(({ text }) => text.trim() === '') ? '' : bullets.map(({ depth, text }) => `${'  '.repeat(depth)}- ${text}`).join('\n'));

const childrenOf = (bullets: readonly Bullet[], index: number): boolean => (bullets[index + 1]?.depth ?? -1) > bullets[index]!.depth;
export interface VisibleBullet {
  bullet: Bullet;
  index: number;
  hasChildren: boolean;
}
export function visibleBullets(bullets: readonly Bullet[]): VisibleBullet[] {
  const visible: VisibleBullet[] = [];
  let hidden: number | null = null;
  bullets.forEach((bullet, index) => {
    if (hidden !== null && bullet.depth > hidden) return;
    const hasChildren = childrenOf(bullets, index);
    hidden = hasChildren && bullet.isFolded ? bullet.depth : null;
    visible.push({ bullet, index, hasChildren });
  });
  return visible;
}

/** 커서에서 나눈다. 펼친 아래 줄이 있으면 그 첫 줄로 들어간다 */
export function splitBullet(bullets: readonly Bullet[], index: number, before: string, after: string): { bullets: Bullet[]; focus: string } {
  const own = bullets[index]!;
  const added = createBullet(after, childrenOf(bullets, index) && !own.isFolded ? clamp(own.depth + 1) : own.depth);
  return { bullets: [...bullets.slice(0, index), { ...own, text: before }, added, ...bullets.slice(index + 1)], focus: added.id };
}
/** 앞 줄보다 한 칸까지만 들어간다 */
export function indentBullet(bullets: readonly Bullet[], index: number, by: 1 | -1): Bullet[] {
  const max = index === 0 ? 0 : clamp(bullets[index - 1]!.depth + 1);
  return bullets.map((bullet, at) => (at === index ? { ...bullet, depth: by < 0 ? clamp(bullet.depth - 1) : Math.max(bullet.depth, clamp(bullet.depth + 1, max)) } : bullet));
}
export const shiftBullets = (bullets: readonly Bullet[], ids: ReadonlySet<string>, by: 1 | -1): Bullet[] => bullets.map((bullet) => (ids.has(bullet.id) ? { ...bullet, depth: clamp(bullet.depth + by) } : bullet));
/** 지운 자리의 바로 앞 줄로 커서가 간다. 다 지우면 빈 줄 하나가 남는다 */
export function removeBullets(bullets: readonly Bullet[], ids: ReadonlySet<string>): { bullets: Bullet[]; focus: string } {
  const first = bullets.findIndex(({ id }) => ids.has(id));
  const left = bullets.filter(({ id }) => !ids.has(id));
  if (left.length === 0) left.push(createBullet());
  return { bullets: left, focus: left[Math.max(0, Math.min(left.length - 1, first - 1))]!.id };
}
/** 끌어 놓거나 붙여 넣은 줄들. 그 줄이 비어 있으면 그 자리를 채운다 */
export function insertBullets(bullets: readonly Bullet[], index: number, added: readonly Bullet[]): Bullet[] {
  const base = bullets[index]?.depth ?? 0;
  const placed = added.map((bullet) => ({ ...bullet, depth: clamp(base + bullet.depth) }));
  return [...bullets.slice(0, bullets[index]?.text.trim() === '' ? index : index + 1), ...placed, ...bullets.slice(index + 1)];
}
