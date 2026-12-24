import type { Piece, SourceInfo } from 'contracts';

export function statusOf({ status, pages, pagesRead, pagesFailed }: SourceInfo): string {
  if (status === 'failed') return '못 엶';
  if (status === 'unknown') return pages > 0 ? `${pages}쪽 · 아직 안 읽음` : '아직 안 읽음';
  if (status === 'reading') return `읽는 중 ${pagesRead}/${pages}쪽`;
  return `${pages}쪽${pagesFailed > 0 ? ` · 못 읽은 쪽 ${pagesFailed}` : ''}`;
}
export const READ_BY: Readonly<Record<Piece['by'], string | null>> = { file: null, ocr: '인식한 글', agent: '에이전트가 읽음', user: '사람이 고침' };
