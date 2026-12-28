import type { ImageId, Region } from 'contracts';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';

export interface SavedImage {
  imageId: ImageId;
  width: number;
  height: number;
}
export const IImageHostService = createServiceIdentifier<IImageHostService>('imageHostService');
/** 떠 둔 그림. 번호는 내용의 지문이라 같은 그림은 한 번만 남는다 */
export interface IImageHostService {
  /** region을 주면 그 자리만, width를 주면 그 너비로 */
  save(bytes: Uint8Array, options?: { region?: Region; width?: number }): Promise<SavedImage>;
  read(imageId: ImageId, width?: number | null): Promise<Uint8Array>;
}
