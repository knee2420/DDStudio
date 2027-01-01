import { X } from 'lucide-react';
import type { HTMLAttributes } from 'react';
import { cn } from '../../../shared/cn';
import './chip.css';

export type ChipProps = HTMLAttributes<HTMLSpanElement> & {
  /** 주면 오른쪽에 빼는 단추가 생긴다 */
  onRemove?: () => void;
  /** 빼는 단추의 이름 */
  removeLabel?: string;
};

/** 붙여 둔 것 하나. 긴 이름은 줄인다 */
export function Chip({ onRemove, removeLabel = '빼기', className, children, ...props }: ChipProps) {
  return (
    <span className={cn('dd-chip', className)} {...props}>
      {children}
      {onRemove && (
        <button type="button" className="dd-chip-remove" aria-label={removeLabel} title={removeLabel} onClick={onRemove}>
          <X size={11} />
        </button>
      )}
    </span>
  );
}
