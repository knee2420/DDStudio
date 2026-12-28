import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ImageId, Region } from 'contracts';
import { IEnvironmentService } from '../../environment/common/environment';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { INativeHost } from '../../native/common/nativeHost';
import { IImageHostService, type SavedImage } from '../common/images';

class ImageHostService implements IImageHostService {
  constructor(
    private readonly environment: IEnvironmentService,
    private readonly native: INativeHost,
  ) {}

  async save(bytes: Uint8Array, options: { region?: Region; width?: number } = {}): Promise<SavedImage> {
    const { png, width, height } = this.native.editImage(bytes, options);
    const imageId = `img_${createHash('sha256').update(png).digest('hex').slice(0, 32)}`;
    await mkdir(this.environment.imagesPath, { recursive: true });
    await writeFile(this.pathOf(imageId), png);
    return { imageId, width, height };
  }
  async read(imageId: ImageId, width?: number | null): Promise<Uint8Array> {
    if (!/^img_[0-9a-f]{32}$/.test(imageId)) throw new AppError('invalid', '그림 번호가 아닙니다');
    const bytes = await readFile(this.pathOf(imageId)).catch((error: unknown) => {
      throw new AppError('not_found', '그림이 없습니다', { cause: error });
    });
    return width ? this.native.editImage(bytes, { width }).png : new Uint8Array(bytes);
  }
  private pathOf(imageId: ImageId): string {
    return join(this.environment.imagesPath, `${imageId}.png`);
  }
}
registerSingleton(IImageHostService, ImageHostService, [IEnvironmentService, INativeHost]);
