import type { HTMLAttributes } from 'react';
import { cn } from '../../../shared/cn';
import './kbd.css';

export type KbdProps = HTMLAttributes<HTMLElement>;

export function Kbd({ className, ...props }: KbdProps) {
  return <kbd className={cn('dd-kbd', className)} {...props} />;
}

export function KbdGroup({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('dd-kbd-group', className)} {...props} />;
}
