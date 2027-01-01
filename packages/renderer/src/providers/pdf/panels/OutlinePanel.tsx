import { Pressable } from 'design-kit/core/inputs/pressable';
import { useMessages } from '../../../parts/messages';
import { useCommand, type GoTo } from '../useSession';

export function OutlinePanel({ page, goTo }: { page: number; goTo: GoTo }) {
  const m = useMessages();
  const outline = useCommand('outline');
  if (!outline) return null;
  if (outline.items.length === 0) return <p className="renderer-empty">{m.noOutline}</p>;
  const current = outline.items.findLast((item) => item.page !== null && item.page <= page);
  return (
    <ul className="renderer-list">
      {outline.items.map((item, index) => (
        <li key={index}>
          <Pressable className="renderer-row" aria-current={item === current ? 'location' : undefined} disabled={item.page === null} style={{ paddingInlineStart: `calc(var(--dd-space-3) * ${item.depth + 1})` }} onClick={() => goTo({ page: item.page! })}>
            <span>{item.title}</span>
            <small>{item.page}</small>
          </Pressable>
        </li>
      ))}
    </ul>
  );
}
