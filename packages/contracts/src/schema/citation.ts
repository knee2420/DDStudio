// 인용한 자료의 서지와, 문서마다 모아 둔 자료
import { z } from 'zod';
import { CitationId, DocumentSourceId, SourceId } from './ids';
import { Anchor, Uri } from './places';

/** 지은이 하나. 단체면 이름을 family에 다 적는다 */
export const CitationAuthor = z.object({ family: z.string().min(1), given: z.string().default('') });
export type CitationAuthor = z.infer<typeof CitationAuthor>;

/** 서지 하나. 모르는 것은 null이고 지어내지 않는다 */
export const Citation = z.object({
  citationId: CitationId,
  /** 논문, 책, 보고서, 웹, 그 밖의 문서 */
  kind: z.enum(['article', 'book', 'report', 'web', 'document']),
  title: z.string().min(1),
  authors: z.array(CitationAuthor).default([]),
  year: z.int().nullable().default(null),
  /** 실린 곳이나 펴낸 곳 */
  venue: z.string().nullable().default(null),
  volume: z.string().nullable().default(null),
  issue: z.string().nullable().default(null),
  pages: z.string().nullable().default(null),
  doi: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  abstract: z.string().default(''),
  /** 다른 글이 인용한 수. 모르면 null */
  citedBy: z.number().nullable().default(null),
  /** 무료로 볼 수 있는지. 모르면 null */
  openAccess: z.boolean().nullable().default(null),
  /** 원문을 가지고 있으면 그것 */
  sourceId: SourceId.nullable().default(null),
  uri: Uri.nullable().default(null),
  /** 찾은 것, 직접 적은 것, 파일에서 가져온 것 */
  origin: z.enum(['search', 'manual', 'import']),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Citation = z.infer<typeof Citation>;

/** 문서 하나에 모아 둔 자료 하나. 자료와 마킹의 내용은 저마다의 자리에 있고 여기는 가리키기만 한다 */
export const DocumentSource = z.object({
  documentSourceId: DocumentSourceId,
  /** 어느 문서의 것인지 */
  uri: Uri,
  /** 문서와 파일, 웹, 서지, 따온 글 */
  kind: z.enum(['file', 'web', 'citation', 'excerpt']),
  title: z.string().min(1),
  /** 한 줄 설명이나 따온 글 */
  excerpt: z.string().default(''),
  fileUri: Uri.nullable().default(null),
  sourceId: SourceId.nullable().default(null),
  citationId: CitationId.nullable().default(null),
  url: z.string().nullable().default(null),
  /** 따온 글이면 그 자리 */
  anchor: Anchor.nullable().default(null),
  /** 누가 따왔는지 */
  origin: z.enum(['person', 'agent', 'comment']).default('person'),
  /** 에이전트에게 근거로 줄지 */
  included: z.boolean().default(true),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type DocumentSource = z.infer<typeof DocumentSource>;
