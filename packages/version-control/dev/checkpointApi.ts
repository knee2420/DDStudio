import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { devApi } from 'dev-book/server';
import type { CheckpointStorage } from '../src/index';
import { createDiskStorage } from '../src/node';

export const CHECKPOINT_API = '/api/checkpoints';

/** 화면에서 실제 디스크 저장소를 부른다. dir을 주지 않으면 임시 폴더를 쓰고 끝날 때 지운다 */
export const checkpointApi = (dir?: string) =>
  devApi({
    base: CHECKPOINT_API,
    create: () => {
      const root = dir ?? mkdtempSync(join(tmpdir(), 'ddstudio-checkpoints-'));
      const folder = join(root, 'checkpoints');
      const storage = createDiskStorage(folder);
      type Input = { [K in keyof CheckpointStorage]-?: Parameters<NonNullable<CheckpointStorage[K]>>[0] };
      return {
        handlers: {
          list: () => storage.list(),
          save: ({ checkpoint }: { checkpoint: Input['save'] }) => storage.save(checkpoint),
          remove: ({ id }: { id: string }) => storage.remove(id),
          hasContent: ({ hash }: { hash: string }) => storage.hasContent(hash),
          readContent: async ({ hash }: { hash: string }) => {
            const bytes = await storage.readContent(hash);
            return bytes && Buffer.from(bytes).toString('base64');
          },
          writeContent: ({ hash, base64 }: { hash: string; base64: string }) => storage.writeContent(hash, Buffer.from(base64, 'base64')),
          keepContents: ({ hashes }: { hashes: string[] }) => storage.keepContents(new Set(hashes)),
          clear: () => rmSync(folder, { recursive: true, force: true }),
        },
        dispose: () => !dir && rmSync(root, { recursive: true, force: true }),
      };
    },
  });
