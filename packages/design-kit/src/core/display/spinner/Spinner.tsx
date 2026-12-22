import { Loader2 } from 'lucide-react';
import { cn } from '../../../shared/cn';
import './spinner.css';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const SIZE_PX = { sm: 14, md: 18, lg: 24 } as const;

export function Spinner({ size = 'md', label = '불러오는 중', className }: SpinnerProps) {
  return (
    <span role="status" aria-label={label} className={cn('dd-spinner', className)}>
      <Loader2 size={SIZE_PX[size]} />
    </span>
  );
}
