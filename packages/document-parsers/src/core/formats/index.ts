import type { DocumentParserSpec } from '../../contract/types';
import { PARSED_FORMATS } from '../formatTable';
import { parseCsv } from './csv';
import { parseDocx } from './docx';
import { parseEpub } from './epub';
import { parseHtml } from './html';
import { parseHwpx } from './hwpx';
import { parseIpynb } from './ipynb';
import { parseJson } from './json';
import { parseOdt } from './odt';
import { parsePptx } from './pptx';
import { parseSubtitle } from './subtitle';
import { parseXlsx } from './xlsx';

/** 형식을 더하면 `formatTable.ts`와 여기에 한 줄씩 는다. 하나를 빠뜨리면 타입이 막는다 */
const PARSE: Record<(typeof PARSED_FORMATS)[number]['id'], DocumentParserSpec['parse']> = {
  docx: parseDocx,
  xlsx: parseXlsx,
  pptx: parsePptx,
  csv: parseCsv,
  hwpx: parseHwpx,
  epub: parseEpub,
  odt: parseOdt,
  html: parseHtml,
  json: parseJson,
  ipynb: parseIpynb,
  subtitle: parseSubtitle,
};
export const BUILTIN_PARSERS: readonly DocumentParserSpec[] = PARSED_FORMATS.map((info) => ({ ...info, parse: PARSE[info.id] }));
