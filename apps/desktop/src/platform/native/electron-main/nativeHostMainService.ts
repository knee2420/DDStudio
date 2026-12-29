import type { Region } from 'contracts';
import { BrowserWindow, dialog, nativeImage, shell, type OpenDialogOptions } from 'electron';
import { countColors } from '../common/countColors';
import { AppError } from '../../ipc/common/appError';
import type { INativeHost } from '../common/nativeHost';

export class NativeHostMainService implements INativeHost {
  async pickFolder(title: string): Promise<string | null> {
    return (await this.open({ properties: ['openDirectory', 'createDirectory'], title }))[0] ?? null;
  }
  pickFiles(): Promise<string[]> {
    return this.open({ properties: ['openFile', 'multiSelections'], title: '자료 고르기' });
  }
  async pickSavePath(title: string, name: string): Promise<string | null> {
    const parent = BrowserWindow.getFocusedWindow();
    const options = { title, defaultPath: name };
    const { canceled, filePath } = await (parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options));
    return canceled || !filePath ? null : filePath;
  }
  moveToTrash(path: string): Promise<void> {
    return shell.trashItem(path);
  }
  openExternal(url: string): Promise<void> {
    return shell.openExternal(url);
  }

  editImage(bytes: Uint8Array, { region, width }: { region?: Region; width?: number }): { png: Uint8Array; width: number; height: number } {
    let image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) throw new AppError('invalid', '읽을 수 없는 그림입니다');
    if (region) {
      const size = image.getSize();
      const x = Math.floor(region.x * size.width);
      const y = Math.floor(region.y * size.height);
      image = image.crop({ x, y, width: Math.max(1, Math.min(size.width - x, Math.ceil(region.width * size.width))), height: Math.max(1, Math.min(size.height - y, Math.ceil(region.height * size.height))) });
    }
    if (width && width < image.getSize().width) image = image.resize({ width: Math.round(width), quality: 'best' });
    return { png: new Uint8Array(image.toPNG()), ...image.getSize() };
  }

  measureColors(bytes: Uint8Array, limit: number): { color: string; share: number }[] {
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) throw new AppError('invalid', '읽을 수 없는 그림입니다');
    return countColors(image.resize({ width: Math.min(200, image.getSize().width), quality: 'good' }).toBitmap(), limit);
  }

  private async open(options: OpenDialogOptions): Promise<string[]> {
    const parent = BrowserWindow.getFocusedWindow();
    const { canceled, filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
    return canceled ? [] : filePaths;
  }
}
