import { Button } from 'design-kit/core/inputs/button';
import { UnfoldVertical } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useReview } from './reviewContext';

/** 바뀐 곳 둘레만 남기고, 그대로인 곳이 길게 이어지면 접을 묶음으로 나눈다 */
export function foldRows<T extends { change: string | null }>(rows: readonly T[], around = 2): Array<{ fold: boolean; rows: T[] }> {
  if (!rows.some((row) => row.change !== null)) return [{ fold: false, rows: [...rows] }];
  const near = new Array<boolean>(rows.length).fill(false);
  rows.forEach((row, i) => row.change !== null && near.fill(true, Math.max(0, i - around), i + around + 1));
  const groups: Array<{ fold: boolean; rows: T[] }> = [];
  rows.forEach((row, i) => {
    const last = groups.at(-1);
    if (last?.fold === !near[i]) last.rows.push(row);
    else groups.push({ fold: !near[i], rows: [row] });
  });
  // 접어서 얻는 것이 없으면 그냥 보여 준다
  return groups.map((group) => ({ ...group, fold: group.fold && group.rows.length > 3 }));
}

export function Fold({ count, columns, children }: { count: number; /** 표 안에 놓을 때 이을 칸 수 */ columns?: number; children: () => ReactNode }) {
  const { t } = useReview();
  const [open, setOpen] = useState(false);
  if (open) return children();
  const button = (
    <Button className="dd-vc-fold" size="xs" variant="ghost" onClick={() => setOpen(true)}>
      <UnfoldVertical size={12} aria-hidden />
      {t('unfold', { count })}
    </Button>
  );
  return columns === undefined ? button : <tr><td colSpan={columns}>{button}</td></tr>;
}
