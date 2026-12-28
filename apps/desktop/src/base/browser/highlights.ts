import { toDisposable, type IDisposable } from '../common/lifecycle';

/**
 * 글 위에 색을 얹는다(CSS Custom Highlight). 문서의 DOM을 고치지 않으므로 편집기와 부딪치지 않는다.
 * 같은 이름을 여러 화면이 함께 쓴다.
 */
const owners = new Map<string, Map<object, readonly Range[]>>();

export function setHighlight(name: string, owner: object, ranges: readonly Range[]): IDisposable {
  let byOwner = owners.get(name);
  if (!byOwner) owners.set(name, (byOwner = new Map()));
  if (ranges.length > 0) byOwner.set(owner, ranges);
  else byOwner.delete(owner);
  refresh(name);
  return toDisposable(() => {
    if (byOwner.get(owner) !== ranges) return;
    byOwner.delete(owner);
    refresh(name);
  });
}

function refresh(name: string): void {
  const ranges = [...(owners.get(name)?.values() ?? [])].flat();
  if (ranges.length > 0) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}
