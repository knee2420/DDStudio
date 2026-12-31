import { createMemoryProvider, FileSystemError, decodeUtf8, encodeUtf8, sha256Hex, type FileSystemProvider } from 'filesystem';
import type { FileContent, WorkspaceHost } from '../src/index';
import type { Files } from './samples';

const isPicture = (path: string) => /\.(png|jpe?g|gif|webp)$/i.test(path);
const bytes = (content: FileContent) => (typeof content === 'string' ? encodeUtf8(content) : content);

/** filesystem을 version-control에 잇는다. 앱에서도 이만큼만 이으면 된다 */
export function hostOf(files: FileSystemProvider): WorkspaceHost {
  return {
    list: async () => (await files.listDir('', { recursive: true })).filter((entry) => entry.kind === 'file').map((entry) => entry.path),
    async read(path) {
      if (!(await files.exists(path))) return null;
      const { data } = await files.readBytes(path);
      return isPicture(path) ? data : decodeUtf8(data);
    },
    async write(path, content, expected) {
      await files.writeBytes(path, bytes(content), expected === null ? { createOnly: true } : { expectedVersion: sha256Hex(bytes(expected)) });
    },
    async remove(path) {
      await files.moveToTrash(path);
    },
    async move(from, to) {
      await files.rename(from, to);
    },
    moveFolder: (from, to) =>
      files.rename(from, to).then(
        () => true,
        (error: unknown) => {
          if (error instanceof FileSystemError && ['NOT_FOUND', 'ALREADY_EXISTS'].includes(error.code)) return false;
          throw error;
        },
      ),
  };
}

export const memoryWorkspace = (files: Files) => createMemoryProvider({ initialFiles: files });
