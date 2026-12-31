import type { FormatHandler, ReviewChange } from '../src/index';
import { useReview, type FormatView } from '../src/react';

interface EnvRow {
  change: string | null;
  name: string;
  before?: string;
  after?: string;
}
interface EnvBody {
  type: 'env';
  rows: EnvRow[];
}

const read = (text: string) => new Map(text.split('\n').filter((line) => line.includes('=')).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));

/** 앱이 더하는 형식의 예. 패키지 안의 파일은 하나도 고치지 않는다 */
export const envFormat: FormatHandler<EnvBody> = {
  id: 'env',
  accepts: (path) => path.endsWith('.env'),
  compare({ before, after }) {
    if (typeof before !== 'string' || typeof after !== 'string') return null;
    const [old, now] = [read(before), read(after)];
    const changes: ReviewChange[] = [];
    const rows = [...new Set([...now.keys(), ...old.keys()])].map((name): EnvRow => {
      const [from, to] = [old.get(name), now.get(name)];
      if (from !== to) changes.push({ id: `env:${name}`, kind: from === undefined ? 'added' : to === undefined ? 'removed' : 'modified', target: 'variable', label: name, requires: [] });
      return { name, change: from === to ? null : `env:${name}`, before: from, after: to };
    });
    return {
      body: { type: 'env', rows },
      changes,
      shown: changes.map((change) => change.id),
      compose: (rejected) => rows.flatMap((row) => {
        const value = row.change && rejected.has(row.change) ? row.before : row.after;
        return value === undefined ? [] : [`${row.name}=${value}\n`];
      }).join(''),
    };
  },
};

function EnvTable({ body }: { body: EnvBody }) {
  const { action, current } = useReview();
  return (
    <>
      {body.rows.map(({ change, name, before, after }) => (
        <p key={name} data-change={change ?? undefined} data-current={(change !== null && change === current) || undefined}>
          <code>{name}: {before !== after && <><del>{before ?? '없음'}</del> → </>}{after ?? '없음'}</code> {change && action?.(change)}
        </p>
      ))}
    </>
  );
}
export const envView: FormatView<EnvBody> = { id: 'env', Body: EnvTable };
