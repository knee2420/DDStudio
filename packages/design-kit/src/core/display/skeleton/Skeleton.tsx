import type { HTMLAttributes } from 'react';
import { cn } from '../../../shared/cn';
import './skeleton.css';

export type SkeletonProps = HTMLAttributes<HTMLDivElement>;

export function Skeleton({ className, ...props }: SkeletonProps) {
  return <div aria-hidden="true" className={cn('dd-skeleton', className)} {...props} />;
}
