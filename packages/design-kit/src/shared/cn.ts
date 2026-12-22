import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function mergeClassName<State>(
  base: string,
  extra?: string | ((state: State) => string | undefined),
): string | ((state: State) => string) {
  if (typeof extra === 'function') {
    return (state: State) => cn(base, extra(state));
  }
  return cn(base, extra);
}
