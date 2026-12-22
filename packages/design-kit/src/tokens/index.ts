import './base.css';

export type ThemeMode = 'light' | 'dark';
export type DensityMode = 'default' | 'compact';

export const BASE_TOKENS = [
  'bg',
  'panel',
  'elevated',
  'subtle',
  'border',
  'border-strong',
  'hover',
  'active',
  'text',
  'text-secondary',
  'muted',
  'accent',
  'accent-hover',
  'accent-soft',
  'on-accent',
  'ring',
  'info',
  'info-soft',
  'success',
  'success-soft',
  'warning',
  'warning-soft',
  'danger',
  'danger-soft',
  'radius-xs',
  'radius-sm',
  'radius-md',
  'radius-lg',
  'radius-full',
  'shadow-xs',
  'shadow-sm',
  'shadow',
  'shadow-lg',
  'z-floating',
  'z-popover',
  'z-modal',
  'z-toast',
  'z-tooltip',
  'control-height-xs',
  'control-height-sm',
  'control-height-md',
  'control-height-lg',
  'space-1',
  'space-2',
  'space-3',
  'space-4',
  'space-5',
  'space-6',
  'ui-font',
  'mono-font',
  'ui-size-xs',
  'ui-size-sm',
  'ui-size',
  'ui-size-lg',
] as const;

export function setTheme(mode: ThemeMode, root: HTMLElement = document.documentElement): void {
  root.setAttribute('data-theme', mode);
  root.classList.toggle('dark', mode === 'dark');
}

export function setDensity(mode: DensityMode, root: HTMLElement = document.documentElement): void {
  if (mode === 'compact') {
    root.setAttribute('data-density', 'compact');
  } else {
    root.removeAttribute('data-density');
  }
}
