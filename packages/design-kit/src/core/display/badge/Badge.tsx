import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '../../../shared/cn';
import './badge.css';

export const badgeVariants = cva('dd-badge', {
  variants: {
    variant: {
      neutral: 'dd-badge--neutral',
      accent: 'dd-badge--accent',
      info: 'dd-badge--info',
      success: 'dd-badge--success',
      warning: 'dd-badge--warning',
      danger: 'dd-badge--danger',
      outline: 'dd-badge--outline',
    },
  },
  defaultVariants: {
    variant: 'neutral',
  },
});

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;

export function Badge({ variant, className, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
