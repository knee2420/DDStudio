import { createHash, randomUUID } from 'node:crypto';
import { basename, resolve, sep } from 'node:path';
import { z } from 'zod';
import { AppError } from '../../ipc/common/appError';
import type { IDatabase } from '../../storage/common/storage';
import type { WorkspaceRecord } from '../common/workspaces';

const KEY = 'workspaces.recent';
const Records = z.array(z.object({ id: z.string(), name: z.string(), rootPath: z.string(), removed: z.boolean().default(false) }));

const keyOf = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);
export const isSamePath = (a: string, b: string): boolean => keyOf(a) === keyOf(b);
export const isInsidePath = (path: string, folder: string): boolean => keyOf(path).startsWith(keyOf(folder.endsWith(sep) ? folder : folder + sep));
export const nameOf = (rootPath: string): string => basename(rootPath) || rootPath;

/**
 * 작업 폴더의 번호 ↔ 지금 있는 곳. 대화, 마킹, 색인은 번호로 묶이므로 폴더를 옮겨도 번호는 그대로다.
 * 목록에서 뺀 것도 적어 두어, 같은 폴더를 다시 열면 전의 번호를 돌려준다.
 */
export class WorkspaceRegistry {
  constructor(private readonly database: Pick<IDatabase, 'records'>) {}

  /** 마지막에 연 것이 앞 */
  async list(): Promise<WorkspaceRecord[]> {
    return (await this.all()).filter(({ removed }) => !removed);
  }
  async get(id: string): Promise<WorkspaceRecord> {
    const found = (await this.list()).find((item) => item.id === id);
    if (!found) throw new AppError('not_found', '목록에 없는 폴더입니다');
    return found;
  }
  /** 그 자리의 폴더가 가진 번호. 처음 보는 폴더면 새로 정한다. 적어 두지는 않는다 */
  async idAt(rootPath: string): Promise<string> {
    const all = await this.all();
    const known = all.find((item) => isSamePath(item.rootPath, rootPath));
    if (known) return known.id;
    // 전에는 경로에서 번호를 만들었다. 그때의 대화가 이어지게 비어 있으면 그 번호를 쓴다
    const old = createHash('sha256').update(keyOf(rootPath)).digest('hex').slice(0, 20);
    return all.some(({ id }) => id === old) ? randomUUID().replaceAll('-', '').slice(0, 20) : old;
  }
  /** 연 것을 맨 앞에 적는다 */
  async opened(id: string, rootPath: string): Promise<void> {
    const rest = (await this.all()).filter((item) => item.id !== id);
    await this.save([{ id, name: nameOf(rootPath), rootPath, removed: false }, ...rest]);
  }
  /** 폴더가 옮겨졌다. 그 안에 있던 다른 작업 폴더도 함께 옮겨 적는다 */
  async moved(id: string, to: string): Promise<void> {
    const all = await this.all();
    const from = all.find((item) => item.id === id)!.rootPath;
    await this.save(
      all.map((item) => {
        if (item.id === id) return { ...item, name: nameOf(to), rootPath: to };
        if (from && isInsidePath(item.rootPath, from)) return { ...item, rootPath: resolve(to, item.rootPath.slice(from.length).replace(/^[\\/]+/, '')) };
        // 그 자리에 있던 것은 이제 없다. 번호는 남긴다
        return isSamePath(item.rootPath, to) ? { ...item, rootPath: '' } : item;
      }),
    );
  }
  async remove(id: string): Promise<void> {
    await this.save((await this.all()).map((item) => (item.id === id ? { ...item, removed: true } : item)));
  }

  private async all(): Promise<z.infer<typeof Records>> {
    return Records.catch([]).parse(await this.database.records.settings.get(KEY));
  }
  private async save(records: z.infer<typeof Records>): Promise<void> {
    await this.database.records.settings.put({ id: KEY, workspaceId: '', keys: {}, body: records });
  }
}
