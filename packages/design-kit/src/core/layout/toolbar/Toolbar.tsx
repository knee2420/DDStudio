import type { HTMLAttributes } from 'react';
import './toolbar.css';

export type ToolbarSurface = 'floating' | 'bar';

export interface ToolbarProps extends HTMLAttributes<HTMLDivElement> {
  surface?: ToolbarSurface;
}

export function Toolbar({ surface = 'floating', className, ...props }: ToolbarProps) {
  return (
    <div
      role="toolbar"
      data-surface={surface}
      className={className ? `dk-toolbar ${className}` : 'dk-toolbar'}
      {...props}
    />
  );
}

export function ToolbarGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="group"
      className={className ? `dk-toolbar-group ${className}` : 'dk-toolbar-group'}
      {...props}
    />
  );
}

export function ToolbarSeparator({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      className={className ? `dk-toolbar-separator ${className}` : 'dk-toolbar-separator'}
      {...props}
    />
  );
}
