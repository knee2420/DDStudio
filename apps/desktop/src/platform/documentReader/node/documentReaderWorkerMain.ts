import { convertDocument } from 'document-parsers';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { serveProcess } from 'process-host/worker';
import type { ConvertedFile, ReadableFile } from '../common/documentReader';
import { AppError } from '../../ipc/common/appError';
import { withShape } from '../../ipc/node/workerError';
import { FileCache } from './openFile';
import { withParseErrors } from './parsing';

const files = new FileCache();
serveProcess(
  withShape({
    describe: ({ file }: { file: ReadableFile }) => files.use(file, (opened) => opened.describe()),
    readPieces: ({ file, pages }: { file: ReadableFile; pages: number[] }, { signal }) =>
      files.use(file, async (opened) => {
        const read = [];
        for (const page of pages) {
          signal.throwIfAborted();
          read.push({ page, pieces: await opened.pieces(page) });
        }
        return read;
      }),
    readText: ({ file }: { file: ReadableFile }) =>
      files.use(file, async (opened) => {
        if (!opened.text) throw new AppError('invalid', '쪽이 있는 자료입니다');
        return opened.text();
      }),
    convert: async ({ path }: { path: string }): Promise<ConvertedFile> => {
      const bytes = new Uint8Array(await readFile(path));
      const { markdown, images } = withParseErrors(() => convertDocument(bytes, { name: basename(path) }));
      return { markdown, images: images.map(({ id, name, bytes: image }) => ({ id, name, bytes: image })) };
    },
    pageImage: ({ file, page, width }: { file: ReadableFile; page: number; width: number }) => files.use(file, (opened) => opened.pageImage(page, width)),
  }),
  { onShutdown: () => files.close() },
);
