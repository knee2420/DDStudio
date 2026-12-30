import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import type { TextBody as Body, TextRow } from '../../formats/text/index';
import { toSuggestion } from '../../formats/text/suggestion';
import { diffTables } from '../../formats/text/tableDiff';
import { ChangeCard } from '../ChangeCard';
import { Fold, foldRows } from '../Fold';
import { InlineText } from '../InlineText';
import { useReview } from '../reviewContext';

const indentOf = (text: string) => /^[ \t]*/.exec(text)![0].length;

/** 화면에 가까워지면 문서 모양으로 그린다. 긴 문서를 한꺼번에 그리면 느리다 */
function Markdown({ text, tone }: { text: string; tone?: 'added' | 'removed' }) {
  const { renderMarkdown } = useReview();
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!host.current || !renderMarkdown) return;
    const observer = new IntersectionObserver(([entry]) => entry!.isIntersecting && startTransition(() => setNear(true)), { rootMargin: '300px' });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [renderMarkdown]);
  // 하위 목록만 떼어 내면 들여쓴 글이 코드로 읽힌다. 들여쓰기는 여백으로 옮긴다
  const indent = indentOf(text);
  const flat = text.split('\n').map((line) => line.slice(Math.min(indent, indentOf(line)))).join('\n');
  // 다른 변경으로 옮겨 갈 때마다 편집기를 다시 그리지 않는다
  const drawn = useMemo(() => (near ? renderMarkdown?.(flat) : undefined), [near, renderMarkdown, flat]);
  return (
    <div ref={host} className="dd-vc-markdown" data-tone={tone} style={{ marginInlineStart: `${indent}ch` }}>
      {drawn ? <div key={flat}>{drawn}</div> : <pre className="dd-vc-plain">{flat}</pre>}
    </div>
  );
}

/** 이어진 그대로인 문단을 한 덩어리로 그린다. 하위 목록에서 시작하면 상위로 나올 때 끊는다 */
function SameRows({ rows }: { rows: TextRow[] }) {
  const parts = useMemo(() => {
    const result: Array<{ indent: number; line: number; text: string }> = [];
    let previousEnd = 0;
    for (const row of rows) {
      const block = (row.after ?? row.before)!;
      const last = result.at(-1);
      const indent = indentOf(block.text);
      if (last && indent >= last.indent) last.text += (block.startLine > previousEnd + 1 ? '\n\n' : '\n') + block.text;
      else result.push({ indent, line: block.startLine, text: block.text });
      previousEnd = block.endLine;
    }
    return result;
  }, [rows]);
  return parts.map((part) => <Markdown key={part.line} text={part.text} />);
}

function TableChange({ before, after, inline }: { before: string; after: string; inline: Body['inline'] }) {
  const table = useMemo(() => diffTables(before, after), [before, after]);
  return (
    <div className="dd-vc-scroll">
      <table className="dd-vc-table">
        <thead>
          <tr>{table.columns.map((column, i) => <th key={i} data-kind={column.kind}>{column.name}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i} data-kind={row.kind}>
              {row.cells.map((cell, j) => (
                <td key={j} data-kind={row.kind === 'same' ? (table.columns[j]!.kind !== 'same' ? table.columns[j]!.kind : cell.before !== cell.after ? 'modified' : 'same') : row.kind}>
                  {row.kind === 'same' && table.columns[j]!.kind === 'same' ? <InlineText before={cell.before ?? ''} after={cell.after ?? ''} inline={inline} /> : (cell.after ?? cell.before)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChangedRow({ row, inline }: { row: TextRow; inline: Body['inline'] }) {
  const { renderMarkdown, review, t } = useReview();
  const { before, after } = row;
  const kind = review.changes.find((change) => change.id === row.change)!.kind;
  const suggestion = useMemo(() => (before && after && kind === 'modified' ? toSuggestion(inline(before.text, after.text)) : null), [before, after, kind, inline]);

  if (!before || !after) {
    const note = kind !== 'moved' ? undefined : t(after ? 'movedHere' : 'movedAway');
    return (
      <ChangeCard id={row.change!} note={note} anchor={kind !== 'moved' || after !== null}>
        <Markdown text={(after ?? before)!.text} tone={after ? 'added' : 'removed'} />
      </ChangeCard>
    );
  }
  const content = () => {
    if (before.role === 'table' && after.role === 'table') return <TableChange before={before.text} after={after.text} inline={inline} />;
    if (before.role === 'code' && after.role === 'code') return <pre className="dd-vc-code"><InlineText before={before.text} after={after.text} inline={inline} /></pre>;
    // 여는 줄이나 닫는 줄만으로는 문서 모양이 되지 않는다
    if (!renderMarkdown || after.part) return <pre className="dd-vc-plain"><InlineText before={before.text} after={after.text} inline={inline} /></pre>;
    if (suggestion) return <Markdown text={suggestion} />;
    return (
      <div className="dd-vc-pair">
        <Markdown text={before.text} tone="removed" />
        <Markdown text={after.text} tone="added" />
      </div>
    );
  };
  return <ChangeCard id={row.change!}>{content()}</ChangeCard>;
}

/** 안에서 바뀐 블록. 여는 줄과 닫는 줄 사이의 것을 한 테두리에 담는다 */
interface Frame {
  change: string;
  open: TextRow;
  items: Item[];
  close: TextRow;
}
type Item = TextRow | Frame;

const partOf = (row: TextRow) => (row.after ?? row.before)!.part;

/** 여는 줄부터 닫는 줄까지를 하나로 묶는다 */
function nest(rows: readonly TextRow[]): Item[] {
  const top: Item[] = [];
  const opened: Array<{ open: TextRow; items: Item[] }> = [];
  for (const row of rows) {
    const items = opened.at(-1)?.items ?? top;
    const part = partOf(row);
    if (part === 'open') opened.push({ open: row, items: [] });
    else if (part === 'close') {
      const { open, items } = opened.pop()!;
      const last = (open.after ?? open.before)!;
      (opened.at(-1)?.items ?? top).push({ change: `inside:${last.startLine}`, open, items, close: row });
    } else items.push(row);
  }
  return top;
}

function FrameView({ frame: { open, items, close }, inline }: { frame: Frame; inline: Body['inline'] }) {
  const { label, title } = (open.after ?? open.before)!;
  const name = [label, title].filter(Boolean).join(' · ');
  return (
    <section className="dd-vc-inside" aria-label={name || undefined}>
      {name && <header className="dd-vc-muted">{name}</header>}
      {open.change !== null && <ChangedRow row={open} inline={inline} />}
      <Items items={items} inline={inline} />
      {close.change !== null && <ChangedRow row={close} inline={inline} />}
    </section>
  );
}

function Items({ items, inline }: { items: readonly Item[]; inline: Body['inline'] }) {
  const groups = useMemo(() => foldRows(items), [items]);
  return groups.map((group, at) => {
    const show = () => {
      const parts: Array<Item | TextRow[]> = [];
      for (const item of group.rows) {
        const last = parts.at(-1);
        if (item.change !== null) parts.push(item);
        else if (Array.isArray(last)) last.push(item as TextRow);
        else parts.push([item as TextRow]);
      }
      return parts.map((part, i) => {
        if (Array.isArray(part)) return <SameRows key={i} rows={part} />;
        return 'open' in part ? <FrameView key={i} frame={part} inline={inline} /> : <ChangedRow key={i} row={part} inline={inline} />;
      });
    };
    return group.fold ? <Fold key={at} count={group.rows.length}>{show}</Fold> : <div key={at}>{show()}</div>;
  });
}

/** Markdown을 읽는 모양 그대로 두고 그 위에 바뀐 곳을 표시한다 */
export function DocumentBody({ body }: { body: Body }) {
  const items = useMemo(() => nest(body.rows), [body.rows]);
  return (
    <div className="dd-vc-document">
      <Items items={items} inline={body.inline} />
    </div>
  );
}
