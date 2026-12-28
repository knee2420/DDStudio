import { Meter } from 'design-kit/core/display/meter';
import './backendCard.css';

export interface QuotaMeterItem {
  readonly id: string;
  readonly label: string;
  /** 0에서 100. 모르면 null */
  readonly usedPercent: number | null;
  readonly remaining: number | null;
  readonly limit: number | null;
  readonly unit: string | null;
  /** 다시 차는 때 */
  readonly resetsAt: number | null;
}

const number = new Intl.NumberFormat('ko', { maximumFractionDigits: 1 });
const time = new Intl.DateTimeFormat('ko', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** 모르는 값을 0이나 무제한으로 보이지 않는다 */
export function describeQuota({ usedPercent, remaining, limit, unit }: QuotaMeterItem): string {
  const suffix = unit ? ` ${unit}` : '';
  if (remaining !== null) return `${number.format(remaining)}${limit === null ? '' : ` / ${number.format(limit)}`}${suffix} 남음`;
  if (usedPercent !== null) return `${number.format(Math.max(0, 100 - usedPercent))}% 남음`;
  return '남은 양을 알려 주지 않음';
}

/** 남은 양 막대. 얼마나 남았는지 모르면 막대를 그리지 않는다 */
export function QuotaMeters({ meters }: { readonly meters: readonly QuotaMeterItem[] }) {
  return (
    <ul className="agent-quota">
      {meters.map((meter) => {
        const left = meter.usedPercent === null ? null : Math.min(100, Math.max(0, 100 - meter.usedPercent));
        return (
          <li key={meter.id} data-low={(left !== null && left <= 10) || undefined}>
            <span>{meter.label}</span>
            <span>{describeQuota(meter)}</span>
            {left !== null && (
              <Meter value={left} aria-label={`${meter.label} 남은 양`}>
                <Meter.Track><Meter.Indicator /></Meter.Track>
              </Meter>
            )}
            {meter.resetsAt !== null && <small>{time.format(meter.resetsAt)}에 다시 참</small>}
          </li>
        );
      })}
    </ul>
  );
}
