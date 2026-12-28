import { Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import type { Event } from '../../../../base/common/event';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';
import type { FileMove } from '../../files/common/fileService';

const Line = z.object({ line: z.int(), text: z.string(), ranges: z.array(z.tuple([z.int(), z.int()])) });
const LinkPlace = Line.extend({ heading: z.string().nullable() });

/** 이 문서와 이어진 것 */
export const DocumentLinks = z.object({
  /** 이 문서를 이은 문서 */
  from: z.array(z.object({ uri: Uri, places: z.array(LinkPlace) })),
  /** 이 문서가 이은 문서. 없는 파일이면 uri가 null */
  to: z.array(z.object({ target: z.string(), uri: Uri.nullable() })),
});
export type DocumentLinks = z.infer<typeof DocumentLinks>;
export const BrokenLinks = z.array(z.object({ uri: Uri, targets: z.array(z.string()) }));
export type BrokenLinks = z.infer<typeof BrokenLinks>;
export const IndexStatus = z.object({ phase: z.enum(['indexing', 'ready']), done: z.int(), total: z.int() });
export type IndexStatus = z.infer<typeof IndexStatus>;
/** 옮긴 뒤에 고칠 문서와, 적힌 글 → 새로 적을 글 */
export const LinkFix = z.object({ uri: Uri, replace: z.array(z.tuple([z.string(), z.string()])), count: z.int() });
export type LinkFix = z.infer<typeof LinkFix>;

export const SearchFiles = defineRequest(
  'workbench.index.search',
  { text: z.string(), matchCase: z.boolean().default(false), limit: z.int().positive().max(2000).default(500) },
  { groups: z.array(z.object({ uri: Uri, matches: z.array(Line) })), truncated: z.boolean() },
);
export type FoundText = z.infer<typeof SearchFiles.output>;
export const GetDocumentLinks = defineRequest('workbench.index.links', { uri: Uri }, { links: DocumentLinks });
export const GetBrokenLinks = defineRequest('workbench.index.brokenLinks', {}, { broken: BrokenLinks });
export const GetIndexStatus = defineRequest('workbench.index.status', {}, { status: IndexStatus });
/** 파일과 어긋났을 때. 지우고 처음부터 다시 만든다. 파일은 건드리지 않는다 */
export const RebuildIndex = defineRequest('workbench.index.rebuild', {});
/** 옮기기 전에 묻는다. saved는 방금 저장해 색인이 아직 모를 수 있는 문서 */
export const PlanLinkFixes = defineRequest('workbench.index.planFixes', { from: Uri, to: Uri, saved: z.array(Uri) }, { fixes: z.array(LinkFix) });
/** 옮긴 뒤에 부른다. 고칠 것이 없어도 색인이 새 이름을 바로 알게 된다 */
export const FixLinks = defineRequest('workbench.index.fix', { from: Uri, to: Uri, fixes: z.array(LinkFix) }, { links: z.int(), documents: z.int(), failed: z.array(Uri) });

export const IndexStatusChanged = defineNotice('workbench.index.statusChanged', { status: IndexStatus });
export const LinksChanged = defineNotice('workbench.index.linksChanged', {});

/** 화면에서 색인에게 묻는 곳. 색인은 본체에 있다 */
export const ISearchIndexService = createServiceIdentifier<ISearchIndexService>('searchIndexService');
export interface ISearchIndexService {
  readonly status: IObservable<IndexStatus>;
  /** 이어진 것이 달라졌을 수 있다 */
  readonly onDidChangeLinks: Event<void>;
  search(query: { text: string; matchCase: boolean }, signal?: AbortSignal): Promise<FoundText>;
  linksOf(uri: Uri): Promise<DocumentLinks>;
  brokenLinks(): Promise<BrokenLinks>;
  rebuild(): Promise<void>;
  planFixes(move: FileMove, saved: readonly Uri[]): Promise<LinkFix[]>;
  fix(move: FileMove, fixes: readonly LinkFix[]): Promise<{ links: number; documents: number; failed: Uri[] }>;
}
