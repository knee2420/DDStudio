import { ParseError, type ParsedDocument } from '../../contract/types';
import { codeBlock } from '../markdown';

interface NotebookCell {
  cell_type?: string;
  source?: string | string[];
}

interface NotebookJson {
  metadata?: {
    title?: string;
    authors?: { name?: string }[];
    language_info?: { name?: string };
    kernelspec?: { language?: string };
  };
  cells?: NotebookCell[];
}

/** Jupyter Notebook(.ipynb)을 Markdown + 코드 블록으로 읽는다 */
export function parseIpynb(bytes: Uint8Array): ParsedDocument {
  let doc: NotebookJson;
  try {
    doc = JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, '')) as NotebookJson;
  } catch (error) {
    throw new ParseError('broken', '올바른 노트북 파일이 아닙니다', { cause: error });
  }
  if (!Array.isArray(doc.cells)) throw new ParseError('broken', '노트북 셀 목록이 없습니다');
  const lang = doc.metadata?.language_info?.name ?? doc.metadata?.kernelspec?.language ?? '';
  const author = doc.metadata?.authors?.map((a) => a.name).filter(Boolean).join(', ') || null;
  const parts = doc.cells
    .map((cell) => {
      const source = (Array.isArray(cell.source) ? cell.source.join('') : (cell.source ?? '')).trim();
      if (!source) return '';
      if (cell.cell_type === 'markdown') return source;
      if (cell.cell_type === 'code') return codeBlock(source, lang);
      return codeBlock(source);
    })
    .filter(Boolean);
  return { title: doc.metadata?.title?.trim() || null, author, parts: [{ name: null, markdown: parts.join('\n\n') }] };
}
