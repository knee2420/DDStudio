import { Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier, type ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { defineRequest } from '../../../../platform/ipc/common/ipc';
import { defineSetting } from '../../../../platform/settings/common/settings';

export const EXPORT_FORMATS = [
  { id: 'pdf', title: 'PDF', extension: 'pdf', hasPages: true },
  { id: 'docx', title: '워드', extension: 'docx', hasPages: false },
  { id: 'epub', title: 'EPUB', extension: 'epub', hasPages: false },
  { id: 'html', title: 'HTML', extension: 'html', hasPages: true },
  { id: 'markdown', title: 'Markdown', extension: 'md', hasPages: false },
] as const;
export const ExportFormat = z.enum(['pdf', 'docx', 'epub', 'html', 'markdown']);
export type ExportFormat = z.infer<typeof ExportFormat>;
export const ExportPaper = z.enum(['A4', 'Letter', 'B5']);

export const ExportDocument = z.object({
  title: z.string().min(1).max(200),
  chapters: z.array(z.object({ uri: Uri, title: z.string(), markdown: z.string() })).min(1).max(500),
  paper: ExportPaper,
  /** 맨 앞에 차례 */
  contents: z.boolean(),
});
export type ExportDocument = z.infer<typeof ExportDocument>;
export const PreviewExport = defineRequest('workbench.export.preview', { document: ExportDocument }, { html: z.string() }, { feature: 'export' });
/** `beside`는 문서 옆에, `pick`은 고른 곳에. 고르다 그만두면 모두 null */
export const RunExport = defineRequest('workbench.export.run', { document: ExportDocument, format: ExportFormat, place: z.enum(['beside', 'pick']) }, { uri: Uri.nullable(), path: z.string().nullable() }, { feature: 'export' });

/** 비우면 보고 있는 문서. 폴더를 주면 그 안의 문서를 이름 차례로 묶는다 */
export const OpenExport = defineCommand<{ uris: Uri[]; folder?: Uri } | void>('export.open');
/** 묻지 않고 바로. 문서 옆에 저장한다 */
export const ExportNow = defineCommand<{ uri: Uri; format: ExportFormat }, { uri: Uri }>('export.run');

export const ExportSetting = defineSetting({
  key: 'export.options',
  title: '내보내기',
  schema: z.object({ format: ExportFormat, paper: ExportPaper, contents: z.boolean(), extras: z.record(z.string(), z.boolean()) }),
  initial: { format: 'pdf', paper: 'A4', contents: false, extras: {} } as { format: ExportFormat; paper: z.infer<typeof ExportPaper>; contents: boolean; extras: Record<string, boolean> },
});

/** 내보낼 글에 덧붙이는 것. 참고문헌, 댓글처럼 기능마다 하나씩 더한다 */
export interface ExportExtra {
  id: string;
  label: string;
  initial: boolean;
  /** 덧붙인 글. 붙일 것이 없으면 받은 그대로 */
  apply(accessor: ServicesAccessor, uri: Uri, markdown: string): string | Promise<string>;
}
const extras: ExportExtra[] = [];
export const registerExportExtra = (extra: ExportExtra): void => void extras.push(extra);
export const getExportExtras = (): readonly ExportExtra[] => extras;

export interface ExportRequest {
  title: string;
  uris: readonly Uri[];
}
export const IExportService = createServiceIdentifier<IExportService>('exportService');
export interface IExportService {
  /** 창에서 고르는 중인 것 */
  readonly asking: IObservable<ExportRequest | null>;
  ask(request: ExportRequest | null): void;
  /** 문서를 읽고 고른 것을 덧붙인다. 저장하지 않은 글도 들어간다 */
  prepare(request: ExportRequest, options: { extras: Readonly<Record<string, boolean>>; paper: ExportDocument['paper']; contents: boolean }): Promise<ExportDocument>;
  preview(document: ExportDocument): Promise<string>;
  run(document: ExportDocument, format: ExportFormat, place: 'beside' | 'pick'): Promise<{ uri: Uri | null; path: string | null }>;
}
