import type { Region } from 'contracts';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

/** 운영체제의 창과 기능. 본체의 나머지는 Electron을 모르고 이것만 쓴다 */
export const INativeHost = createServiceIdentifier<INativeHost>('nativeHost');
export interface INativeHost {
  /** 취소하면 null */
  pickFolder(title: string): Promise<string | null>;
  pickFiles(): Promise<string[]>;
  /** 저장할 곳. 취소하면 null */
  pickSavePath(title: string, name: string): Promise<string | null>;
  moveToTrash(path: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  /** 그림을 자르고 줄인다. 원래보다 키우지는 않는다. 읽을 수 없는 그림이면 `invalid` */
  editImage(bytes: Uint8Array, options: { region?: Region; width?: number }): { png: Uint8Array; width: number; height: number };
  /** 많이 쓴 색부터. 비슷한 색은 하나로 본다. share는 0에서 1 */
  measureColors(bytes: Uint8Array, limit: number): { color: string; share: number }[];
}
