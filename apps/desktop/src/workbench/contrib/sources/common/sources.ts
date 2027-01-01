import { Claim, ExcerptCard, ImageId, Link, Mark, MarkSet, Piece, Ref, SourceCard, SourceId, SourceInfo, SourceStats, Target, UserFix, Uri, Verdict } from 'contracts';
import { z } from 'zod';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { Bytes, defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

export const SummarizeSources = defineRequest('workbench.source.summarize', { targets: z.array(Target) }, { stats: SourceStats });
/** 작업 폴더 밖의 자료. 사본을 두고 번호로만 가리킨다 */
export const AddSource = defineRequest('workbench.source.add', { pick: z.boolean(), name: z.string().nullable().default(null), bytes: Bytes.nullable().default(null) }, { sources: z.array(SourceInfo) });
/** 앱 안에서 보고 있는 웹 페이지의 본문을 사본으로 고정한다 */
export const AddWebPage = defineRequest('workbench.source.addPage', { url: z.url({ protocol: /^https?$/ }), html: z.string().max(20_000_000), text: z.string().max(2_000_000).default('') }, { source: SourceInfo }, { feature: 'webViewer' });
/** 웹 탭에서 사람이 짚은 자리 */
export const WebRegion = z.object({
  url: z.url({ protocol: /^https?$/ }), title: z.string().max(1_000), selector: z.string().max(5_000), text: z.string().max(20_000), html: z.string().max(100_000),
  styles: z.record(z.string().max(100), z.string().max(5_000)), width: z.number(), image: Bytes.nullable(),
});
export type WebRegion = z.infer<typeof WebRegion>;
/** 짚은 자리를 글과 그림으로 고정한다. 글이 먼저 온다 */
export const AddWebRegion = defineRequest('workbench.source.addRegion', { region: WebRegion }, { sources: z.array(SourceInfo) }, { feature: 'webAnalysis' });
/** 들여 놓은 자료의 목록 */
export const ListOutsideSources = defineRequest('workbench.source.list', {}, { sources: z.array(SourceInfo) });
/** 목록에서 뺀다. 사본도 지운다 */
export const RemoveSource = defineRequest('workbench.source.remove', { sourceId: SourceId });
/** 내 문서로 부르면 주장과 판정이, 자료로 부르면 마킹이 온다 */
export const LoadSource = defineRequest(
  'workbench.source.load',
  { target: Target },
  { source: SourceInfo.nullable(), card: SourceCard.nullable(), sets: z.array(MarkSet), marks: z.array(Mark), links: z.array(Link), cards: z.array(ExcerptCard), claims: z.array(Claim), verdicts: z.array(Verdict) },
);
export const ReadSource = defineRequest('workbench.source.read', { sourceId: SourceId, page: z.int().positive().nullable().default(null) }, { pieces: z.array(Piece) });
/** 자료의 글. 쪽이 있으면 앞에서부터 max만큼 찰 때까지만 읽는다 */
export const ReadSourceText = defineRequest('workbench.source.text', { uri: Uri.nullable(), sourceId: SourceId.nullable(), max: z.int().positive().nullable().default(null) }, { text: z.string() });
export const ReadImage = defineRequest('workbench.source.image', { imageId: ImageId, width: z.int().positive().nullable().default(null) }, { bytes: Bytes });
export const CorrectSource = defineRequest('workbench.source.correct', { fix: UserFix });
export const KeepSource = defineRequest('workbench.source.keep', { sourceId: SourceId }, { uri: Uri });
/** 내용은 담지 않는다. 화면이 `workbench.source.load`로 받는다 */
export const SourceChanged = defineNotice('workbench.source.changed', { refs: z.array(Ref), what: z.enum(['source', 'marks', 'links']) });

/** 원문과 알아본 것을 나란히 */
export const ViewSource = defineCommand<{ target: Target; show?: 'text' | 'pieces' | 'copy' }>('source.view');
export const CorrectSourceText = defineCommand<{ fix: UserFix }>('source.correct');
export const KeepAsScrap = defineCommand<{ sourceId: SourceId }, { uri: Uri }>('source.keep');
export const AddOutsideSource = defineCommand('source.add');
export const RemoveOutsideSource = defineCommand<{ sourceId: SourceId }>('source.remove');

export const SOURCE_VIEW = 'source';

export type SourceState = Awaited<ReturnType<typeof LoadSource.output.parse>>;
export type SourceKey = { uri: Uri | null; sourceId: SourceId | null };

export interface BorrowedImage extends IDisposable {
  readonly url: Promise<string>;
}
export const ISourcesService = createServiceIdentifier<ISourcesService>('sourcesService');
/** 화면이 아는 자료. 본체에서 바뀌면 저절로 다시 받는다 */
export interface ISourcesService {
  /** 작업 폴더 밖의 자료 */
  readonly outside: IObservable<readonly SourceInfo[]>;
  /** 문서나 자료 하나에 딸린 것. 아직 받지 못했으면 null */
  stateOf(key: SourceKey): IObservable<SourceState | null>;
  add(files: readonly File[] | null): Promise<readonly SourceInfo[]>;
  addPage(page: { url: string; html: string; text: string }): Promise<SourceInfo>;
  addWebRegion(region: WebRegion): Promise<readonly SourceInfo[]>;
  remove(sourceId: SourceId): Promise<void>;
  pieces(sourceId: SourceId, page: number | null): Promise<readonly Piece[]>;
  text(key: SourceKey, max?: number): Promise<string>;
  correct(fix: UserFix): Promise<void>;
  keep(sourceId: SourceId): Promise<Uri>;
  /** 보이는 동안만 빌린다. 다 보면 dispose를 부른다. 화면에서는 `useImage`로 쓴다 */
  image(imageId: ImageId, width?: number): BorrowedImage;
}
