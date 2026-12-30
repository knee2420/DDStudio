import type { ProviderInfo } from '../../contract/types';

export const webProvider = {
  id: 'web',
  mimes: ['text/html', 'application/xhtml+xml'],
  extensions: ['html', 'htm'],
  load: () => import('./WebView'),
} satisfies ProviderInfo & { load: unknown };
