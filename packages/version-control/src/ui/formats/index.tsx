import type { FileContent, ReviewBody } from '../../contract/types';
import type { BinaryBody } from '../../formats/binary/index';
import type { CsvBody as CsvData } from '../../formats/csv/index';
import type { JsonBody } from '../../formats/json/index';
import type { OutlineBody as OutlineData } from '../../formats/outline/index';
import type { TextBody } from '../../formats/text/index';
import type { FormatView } from '../formatView';
import { SourceBody } from '../SourceBody';
import { CsvBody } from './CsvBody';
import { DocumentBody } from './DocumentBody';
import { OutlineBody } from './OutlineBody';
import { Pictures } from './Pictures';
import { PropertiesBody, ValuesBody } from './ValueTable';

const documentView: FormatView<TextBody> = {
  id: 'document',
  Body: ({ body }) => (
    <>
      <PropertiesBody rows={body.properties} />
      <DocumentBody body={body} />
    </>
  ),
  // 속성은 원문에서도 표에서 정한다
  Source: ({ body }) => (
    <>
      <PropertiesBody rows={body.properties} />
      <SourceBody />
    </>
  ),
};
const textView: FormatView<TextBody> = { id: 'text' };
const outlineView: FormatView<OutlineData> = { id: 'outline', Body: OutlineBody };
const csvView: FormatView<CsvData> = { id: 'csv', Body: CsvBody };
const jsonView: FormatView<JsonBody> = { id: 'json', Body: ({ body }) => <ValuesBody rows={body.rows} /> };
const binaryView: FormatView<BinaryBody> = { id: 'binary', Body: Pictures, noSource: true };

const VIEWS: readonly FormatView[] = [documentView, textView, outlineView, jsonView, csvView, binaryView];

/** 앱이 넣은 화면을 먼저 찾는다. 화면이 없는 형식은 원문이나 통째로 보여 준다 */
export function viewFor(body: ReviewBody, contents: ReadonlyArray<FileContent | null>, extra: readonly FormatView[]): { view: FormatView; registered: boolean } {
  const found = [...extra, ...VIEWS].find((view) => view.id === body.type);
  if (found) return { view: found, registered: true };
  return { view: contents.some((content) => content !== null && typeof content !== 'string') ? binaryView : textView, registered: false };
}
