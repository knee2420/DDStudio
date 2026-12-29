import { readFile } from 'node:fs/promises';
import { AppError } from '../../ipc/common/appError';
import type { ReadableFile } from '../common/documentReader';
import type { OpenedFile, OpenFormat } from './formats/format';
import { openImageFile } from './formats/image';
import { openOfficeFile } from './formats/office';
import { openPdfFile } from './formats/pdf';
import { openTextFile } from './formats/text';

/** 형식을 늘리려면 여기와 `SOURCE_FORMATS`에 한 줄씩 더한다 */
const FORMATS: Readonly<Record<string, OpenFormat>> = { pdf: openPdfFile, image: openImageFile, text: openTextFile, office: openOfficeFile };
const KEEP = 3;

/** 방금 연 파일을 몇 개 들고 있는다. 쪽마다 새로 열지 않는다 */
export class FileCache {
  private readonly opened = new Map<string, Promise<OpenedFile>>();

  async use<T>({ path, version, format }: ReadableFile, work: (file: OpenedFile) => Promise<T>): Promise<T> {
    const key = `${format}|${version}|${path}`;
    let file = this.opened.get(key);
    if (!file) {
      const open = FORMATS[format];
      if (!open) throw new AppError('invalid', `아직 열 수 없는 형식입니다: ${format}`);
      file = readFile(path).then((bytes) => open(new Uint8Array(bytes), path));
      file.catch(() => this.opened.delete(key));
    }
    // 방금 쓴 것이 뒤로 간다
    this.opened.delete(key);
    this.opened.set(key, file);
    const result = await work(await file);
    while (this.opened.size > KEEP) {
      const [oldest, old] = this.opened.entries().next().value!;
      this.opened.delete(oldest);
      await old.then((each) => each.close(), () => undefined);
    }
    return result;
  }
  async close(): Promise<void> {
    const files = [...this.opened.values()];
    this.opened.clear();
    await Promise.all(files.map((file) => file.then((each) => each.close(), () => undefined)));
  }
}
