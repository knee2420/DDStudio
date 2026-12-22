import type { HTMLAttributes } from 'react';
import './card.css';

export type CardVariant = 'outlined' | 'panel' | 'floating' | 'synced' | 'callout';
export type CardTone = 'note' | 'tip' | 'important' | 'warning' | 'caution';
export type CardPadding = 'none' | 'sm' | 'md';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  tone?: CardTone;
  padding?: CardPadding;
}

export function Card({
  variant = 'outlined',
  tone,
  padding = 'none',
  className,
  ...props
}: CardProps) {
  return (
    <div
      data-variant={variant}
      data-tone={tone}
      data-padding={padding === 'none' ? undefined : padding}
      className={className ? `dk-card ${className}` : 'dk-card'}
      {...props}
    />
  );
}
