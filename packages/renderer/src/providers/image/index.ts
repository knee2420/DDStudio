import type { ProviderInfo } from '../../contract/types';

// svg는 스크립트를 담을 수 있지만 <img>로 열면 실행되지 않는다
export const imageProvider = {
  id: 'image',
  mimes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'],
  extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'],
  load: () => import('./ImageView'),
} satisfies ProviderInfo & { load: unknown };
