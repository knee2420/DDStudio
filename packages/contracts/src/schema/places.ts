// 가리키기: 어느 것의 어디인지
import { z } from 'zod';
import { SnapshotId, SourceId } from './ids';

/** 문서나 자료의 주소 */
export const Uri = z.string();
export type Uri = z.infer<typeof Uri>;

/** 읽은 때의 버전 */
export const Version = z.string();
export type Version = z.infer<typeof Version>;

/** 쪽 안의 네모 */
export const Region = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1),
  })
  .refine((r) => r.x + r.width <= 1 + 1e-6 && r.y + r.height <= 1 + 1e-6, { error: '쪽 밖으로 나갈 수 없습니다' });
export type Region = z.infer<typeof Region>;

/** 어느 쪽의 어디 */
export const PageRegion = z.object({
  /** 1부터 */
  page: z.int().positive(),
  /** 그 쪽 안의 네모 */
  region: Region,
});
export type PageRegion = z.infer<typeof PageRegion>;

/** 글 안의 처음과 끝 */
export const TextRange = z
  .object({ start: z.int().nonnegative(), end: z.int().nonnegative() })
  .refine((r) => r.start <= r.end, { error: 'end는 start보다 앞설 수 없습니다', path: ['end'] });
export type TextRange = z.infer<typeof TextRange>;

/** 자료 안의 자리 */
export const Anchor = z.discriminatedUnion('kind', [
  /** 글과 웹 */
  z.object({ kind: z.literal('text'), start: z.int().nonnegative(), end: z.int().nonnegative() }),
  /** 우리 문서의 블록이나 줄. range가 없으면 블록 전체 */
  z.object({ kind: z.literal('node'), nodeId: z.string().min(1), range: TextRange.nullable().default(null) }),
  /** PDF와 그림. 여러 줄이나 다음 쪽으로 이어지면 네모가 여럿 */
  z.object({ kind: z.literal('page'), parts: z.array(PageRegion).min(1) }),
  /** 표 파일 */
  z.object({ kind: z.literal('cell'), sheet: z.string(), range: z.string() }),
  /** 글로 다시 찾을 때 */
  z.object({ kind: z.literal('quote'), exact: z.string().min(1), prefix: z.string().default(''), suffix: z.string().default('') }),
  /** 소리와 영상 */
  z.object({ kind: z.literal('time'), startMs: z.number().nonnegative(), endMs: z.number().nonnegative() }),
]);
export type Anchor = z.infer<typeof Anchor>;

/** 어느 것의 어디 */
export const Target = z.object({
  /** 작업 폴더 안의 것이면 */
  uri: Uri.nullable().default(null),
  /** 자료로 등록된 것이면 */
  sourceId: SourceId.nullable().default(null),
  /** 사본을 가리킬 때 */
  snapshotId: SnapshotId.nullable().default(null),
  /** 없으면 전체 */
  anchor: Anchor.nullable().default(null),
  /** 사람에게 보일 이름. 「서비스 소개 · 2. 기능」 */
  label: z.string(),
});
export type Target = z.infer<typeof Target>;

/** 번호로 가리키기 */
export const Ref = z.object({
  /** 무엇의 번호인지 */
  kind: z.enum(['mark', 'claim', 'card', 'verdict', 'hunk', 'source', 'document', 'context']),
  /** 그 번호 */
  id: z.string(),
});
export type Ref = z.infer<typeof Ref>;
