import { Anchor, CommentMaterial, Uri } from 'contracts';
import { z } from 'zod';

/** 글의 한 자리에 무엇을 쓸지. 읽힐 자료와 지침을 모아 두고, 그것으로 본문을 짓는다 */
export const SectionNote = z.object({
  noteId: z.string().min(1),
  uri: Uri,
  /** 어느 글에. 빈 문서거나 문서 전체의 메모면 null */
  anchor: Anchor.nullable().default(null),
  /** 그 글 바로 아래의 빈 줄 */
  isBelow: z.boolean().default(false),
  title: z.string().min(1),
  /** 지침. `- `로 적은 불릿이고, 자료는 `@[이름](ref:번호)`로 끼어 있다 */
  text: z.string().default(''),
  /** 지침에 끼운 자료 */
  refs: z.record(z.string(), CommentMaterial).default({}),
  /** 지침은 건드리지 않고 목록에만 더한 자료 */
  added: z.array(CommentMaterial).default([]),
  /** 체크를 끈 자료. 적히지 않은 것은 모두 읽는다 */
  excluded: z.array(z.string()).default([]),
  /** 이 메모로 지은 글. 오래된 것이 앞 */
  revisions: z.array(z.object({ prompt: z.string(), text: z.string(), sources: z.array(z.string()), createdAt: z.number() })).default([]),
  /** 완료한 시각 */
  resolvedAt: z.number().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type SectionNote = z.infer<typeof SectionNote>;
/** 고칠 수 있는 칸. 나머지는 앱이 정한다 */
export type NoteEdit = Partial<Pick<SectionNote, 'text' | 'refs' | 'added' | 'excluded'>>;
/** 목록에서 펴 둔 것. 편 적이 없으면(undefined) 첫 메모가 펴져 있다 */
export interface NotesLook {
  opened: string | null | undefined;
  /** 하나만 크게 보기 */
  large: string | null;
}
