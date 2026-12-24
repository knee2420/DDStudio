import { openPdf, PdfError } from 'renderer/node';
import { AppError } from '../../../ipc/common/appError';
import type { OpenFormat } from './format';

export const openPdfFile: OpenFormat = async (bytes) => {
  const pdf = await openPdf(bytes).catch((error: unknown) => {
    if (error instanceof PdfError && error.code === 'password') throw new AppError('locked', '비밀번호가 걸린 PDF입니다');
    throw new AppError('io_error', 'PDF를 열지 못했습니다. 파일이 깨졌을 수 있습니다', { cause: error });
  });
  return {
    async describe() {
      const { title, author, pageCount, pagesWithoutText } = await pdf.run('info', {});
      const { items } = await pdf.run('outline', {});
      return { title: title?.trim() || null, author: author?.trim() || null, pages: pageCount, emptyPages: pagesWithoutText, outline: items.map((item) => ({ ...item, made: false })) };
    },
    async pieces(page) {
      const { pages } = await pdf.run('readPieces', { pages: [page] });
      return pages[0]!.pieces.flatMap(({ kind, text, regions }) => (regions.length === 0 ? [] : [{ kind, text, anchor: { kind: 'page' as const, parts: regions.map((region) => ({ page, region })) } }]));
    },
    pageImage: async (page, width) => (await pdf.run('pageImage', { page, width: Math.round(Math.min(4000, Math.max(100, width))) })).bytes,
    close: () => pdf.close(),
  };
};
