import type { DocumentFormat, ParsedDocument } from '../../contract/types';
import { parseCsv } from './csv';
import { parseDocx } from './docx';
import { parseEpub } from './epub';
import { parseHwpx } from './hwpx';
import { parsePptx } from './pptx';
import { parseXlsx } from './xlsx';

/** 형식을 더하면 여기에 한 줄이 는다 */
export const FORMATS: Record<DocumentFormat, { extensions: readonly string[]; parse(bytes: Uint8Array): ParsedDocument }> = {
  docx: { extensions: ['docx', 'docm'], parse: parseDocx },
  xlsx: { extensions: ['xlsx', 'xlsm'], parse: parseXlsx },
  pptx: { extensions: ['pptx', 'pptm'], parse: parsePptx },
  csv: { extensions: ['csv', 'tsv'], parse: parseCsv },
  hwpx: { extensions: ['hwpx'], parse: parseHwpx },
  epub: { extensions: ['epub'], parse: parseEpub },
};
