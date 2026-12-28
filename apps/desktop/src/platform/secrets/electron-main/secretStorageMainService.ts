import { safeStorage } from 'electron';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { Sequencer } from '../../../base/common/async';
import { AppError } from '../../ipc/common/appError';
import type { ILogService } from '../../log/common/log';
import type { ISecretStorage } from '../common/secrets';

const Saved = z.record(z.string(), z.string());

/** 잠근 값을 파일 하나에 모아 둔다. DB와 따로 두어 DB를 복사해도 키가 따라가지 않는다 */
export class SecretStorageMainService implements ISecretStorage {
  private readonly sequence = new Sequencer();

  constructor(
    private readonly path: string,
    private readonly log: ILogService,
  ) {}

  async has(name: string): Promise<boolean> {
    return (await this.get(name)) !== null;
  }
  async get(name: string): Promise<string | null> {
    const locked = (await this.read())[name];
    if (locked === undefined || !canLock()) return null;
    try {
      return safeStorage.decryptString(Buffer.from(locked, 'base64'));
    } catch {
      this.log.warn(`보관한 키를 열지 못했습니다: ${name}`);
      return null;
    }
  }
  set(name: string, value: string): Promise<void> {
    if (!canLock()) throw new AppError('io_error', '이 컴퓨터에서는 키를 안전하게 보관할 수 없습니다', { hint: '운영체제의 암호 보관함을 켜 주세요' });
    return this.change((saved) => ({ ...saved, [name]: safeStorage.encryptString(value).toString('base64') }));
  }
  delete(name: string): Promise<void> {
    return this.change(({ [name]: _, ...rest }) => rest);
  }

  private async read(): Promise<z.infer<typeof Saved>> {
    let text: string;
    try {
      text = await readFile(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw error;
    }
    try {
      return Saved.parse(JSON.parse(text));
    } catch {
      throw new AppError('io_error', '키를 보관한 파일이 망가졌습니다', { hint: `지우고 키를 다시 넣어 주세요: ${this.path}` });
    }
  }
  /** 쓰다가 꺼져도 앞의 것이 남게, 옆에 쓰고 나서 바꾼다 */
  private change(change: (saved: z.infer<typeof Saved>) => z.infer<typeof Saved>): Promise<void> {
    return this.sequence.run('write', async () => {
      const next = change(await this.read());
      await mkdir(dirname(this.path), { recursive: true });
      await writeFile(`${this.path}.new`, JSON.stringify(next), { mode: 0o600 });
      await rename(`${this.path}.new`, this.path);
    });
  }
}

/** 리눅스에 암호 보관함이 없으면 정해진 글자로 가리기만 한다. 그것은 잠근 것이 아니다 */
function canLock(): boolean {
  return safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
}
