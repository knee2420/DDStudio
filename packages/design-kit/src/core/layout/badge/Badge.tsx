import type { HTMLAttributes } from 'react';
import './badge.css';

export type BadgeTone = 'neutral' | 'accent' | 'evidence' | 'search' | 'change' | 'warning' | 'highlight' | 'note';
export type BadgeVariant = 'soft' | 'solid';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  variant?: BadgeVariant;
}

export function Badge({ tone = 'accent', variant = 'soft', className, ...props }: BadgeProps) {
  return (
    <span
      data-tone={tone}
      data-variant={variant}
      className={className ? `dk-badge ${className}` : 'dk-badge'}
      {...props}
    />
  );
}
