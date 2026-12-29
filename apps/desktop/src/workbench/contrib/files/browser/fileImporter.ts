import type { Uri } from 'contracts';
import { joinPath, parentOf } from '../../../../base/common/path';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { IFileService } from '../../../services/files/common/fileService';
import { IExplorerService } from './explorerService';

export const IFileImporter = createServiceIdentifier<IFileImporter>('fileImporter');
/** 컴퓨터에서 끌어 온 파일과 폴더를 작업 폴더에 복사한다. 원래 것은 그대로 둔다 */
export interface IFileImporter {
  importInto(folder: Uri, data: DataTransfer): Promise<Uri[]>;
}

interface Found {
  file: File;
  /** 끌어 온 폴더 안에서의 자리. 폴더가 아니면 이름만 */
  path: string;
}

class FileImporter implements IFileImporter {
  constructor(
    private readonly files: IFileService,
    private readonly explorer: IExplorerService,
    private readonly notifications: INotificationService,
  ) {}

  async importInto(folder: Uri, data: DataTransfer): Promise<Uri[]> {
    // 놓은 일이 끝나면 담긴 것을 읽을 수 없으므로 먼저 꺼내 둔다
    const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry() ?? []);
    const loose = entries.length === 0 ? [...data.files] : [];
    const made: Uri[] = [];
    try {
      const top = new Map<string, Uri>();
      for (const { file, path } of [...loose.map((each) => ({ file: each, path: each.name })), ...(await Promise.all(entries.map((entry) => read(entry)))).flat()]) {
        const [root = '', ...rest] = path.split('/');
        if (rest.length > 0 && !top.has(root)) top.set(root, await this.explorer.freeUri(folder, root));
        const into = rest.length > 0 ? joinPath(top.get(root)!, parentOf(rest.join('/'))) : folder;
        made.push(await this.files.importFile(into, file.name, new Uint8Array(await file.arrayBuffer())));
      }
    } catch (error) {
      this.notifications.error(error, made.length > 0 ? `${made.length}개만 가져왔습니다` : '가져오지 못했습니다');
      return made;
    }
    if (made.length > 0) this.notifications.info(`${made.length}개를 가져왔습니다`, { detail: folder || '맨 위' });
    return made;
  }
}

async function read(entry: FileSystemEntry, base = ''): Promise<Found[]> {
  const path = base ? `${base}/${entry.name}` : entry.name;
  if (entry.isFile) return [{ file: await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)), path }];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: Found[] = [];
  // 한 번에 백 개까지만 준다
  for (;;) {
    const children = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (children.length === 0) return found;
    for (const child of children) found.push(...(await read(child, path)));
  }
}
registerSingleton(IFileImporter, FileImporter, [IFileService, IExplorerService, INotificationService]);
