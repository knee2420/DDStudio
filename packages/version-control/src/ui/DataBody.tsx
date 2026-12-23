import { useEffect, useState } from 'react';
import type { JsonRow, PropertyRow, ReviewBody } from '../core/types';
import { DecisionButtons } from './ChangeCard';
import { useReview } from './reviewContext';

function show(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item !== 'object')) return value.join(', ');
  return JSON.stringify(value, null, 2);
}

function ValueRow({ change: id, name, before, after }: { change: string | null; name: string; before?: { value: unknown }; after?: { value: unknown } }) {
  const { review, state, current, t } = useReview();
  const change = review.changes.find((candidate) => candidate.id === id);
  const cell = (side: { value: unknown } | undefined, tone: 'added' | 'removed') => <td data-kind={change && side ? tone : 'same'}>{side ? show(side.value) : <span className="dd-vc-muted">{t('none')}</span>}</td>;
  return (
    <tr data-change={id ?? undefined} data-kind={change?.kind} data-current={(id !== null && current === id) || undefined} data-decision={id ? state.decisions.get(review.entry.path)?.get(id) : undefined}>
      <th scope="row">
        {name}
        {change?.reason && <div className="dd-vc-reason">{change.reason}</div>}
      </th>
      {change ? (
        <>
          {cell(before, 'removed')}
          {cell(after, 'added')}
        </>
      ) : (
        <td colSpan={2}>{show((after ?? before)!.value)}</td>
      )}
      <td className="dd-vc-actions">{change && <DecisionButtons change={change} />}</td>
    </tr>
  );
}

function ValueTable({ name, children }: { name: string; children: React.ReactNode }) {
  const { t } = useReview();
  return (
    <div className="dd-vc-scroll">
      <table className="dd-vc-table dd-vc-values">
        <thead>
          <tr>
            <th>{name}</th>
            <th>{t('before')}</th>
            <th>{t('after')}</th>
            <th aria-hidden />
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function PropertiesBody({ rows }: { rows: readonly PropertyRow[] }) {
  const { t } = useReview();
  return (
    <section aria-label={t('properties')}>
      <ValueTable name={t('properties')}>
        {rows.map((row) => <ValueRow key={row.key} change={row.change} name={row.key} before={'before' in row ? { value: row.before } : undefined} after={'after' in row ? { value: row.after } : undefined} />)}
      </ValueTable>
    </section>
  );
}

export function JsonBody({ rows }: { rows: readonly JsonRow[] }) {
  const { review, t } = useReview();
  return (
    <ValueTable name={t('path')}>
      {rows.map((row) => <ValueRow key={row.change} change={row.change} name={review.changes.find((change) => change.id === row.change)!.label || '/'} before={row.before} after={row.after} />)}
    </ValueTable>
  );
}

const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };

function Picture({ bytes, side }: { bytes: Uint8Array | null; side: 'before' | 'after' }) {
  const { review, t } = useReview();
  const type = IMAGE[/\.(\w+)$/.exec(review.entry.path)?.[1]?.toLowerCase() ?? ''];
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes || !type) return;
    const made = URL.createObjectURL(new Blob([bytes.slice()], { type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [bytes, type]);
  return (
    <figure data-tone={side === 'before' ? 'removed' : 'added'}>
      <figcaption>
        {t(side)} · {bytes ? t('binary.size', { size: bytes.length.toLocaleString() }) : t('none')}
      </figcaption>
      {bytes && url && <img src={url} alt={t('binary.preview', { side: t(side) })} />}
    </figure>
  );
}

export function BinaryBody({ body }: { body: Extract<ReviewBody, { type: 'binary' }> }) {
  return (
    <div className="dd-vc-pictures">
      <Picture bytes={body.before} side="before" />
      <Picture bytes={body.after} side="after" />
    </div>
  );
}
