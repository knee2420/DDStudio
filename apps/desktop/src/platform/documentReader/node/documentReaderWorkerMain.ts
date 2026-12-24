import { serveProcess } from 'process-host/worker';
import type { ReadableFile } from '../common/documentReader';
import { withShape } from '../../ipc/node/workerError';
import { FileCache } from './openFile';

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
    pageImage: ({ file, page, width }: { file: ReadableFile; page: number; width: number }) => files.use(file, (opened) => opened.pageImage(page, width)),
  }),
  { onShutdown: () => files.close() },
);
