import type { FileSystemProvider } from 'filesystem';
import type { Uri } from 'contracts';
import { AppError, isAppError } from '../../ipc/common/appError';
import { withFileErrors } from './fileErrors';

/** 정해 둔 자리에 새 파일로 쓴다. 똑같은 파일이 이미 있으면 된 것이고, 다른 파일이면 덮어쓰지 않는다 */
export async function writeNew(files: FileSystemProvider, uri: Uri, bytes: Uint8Array): Promise<void> {
  try {
    await withFileErrors(() => files.writeBytes(uri, bytes, { createOnly: true }));
  } catch (error) {
    if (!isAppError(error, 'conflict')) throw error;
    const { data } = await withFileErrors(() => files.readBytes(uri));
    if (!Buffer.from(data).equals(bytes)) throw new AppError('conflict', `같은 이름의 다른 파일이 생겨 넣지 못했습니다: ${uri}`, { cause: error });
  }
}
