import type { CommentMaterial } from 'contracts';

/** 처음에 외부 소스만 접혀 있다 */
export const SOURCE_GROUPS = [
  { id: 'library', title: '라이브러리 소스', isOpen: true },
  { id: 'vault', title: '볼트 소스', isOpen: true },
  { id: 'external', title: '외부 소스', isOpen: false },
] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number]['id'];
export type SourceKind = 'image' | 'video' | 'pdf' | 'web' | 'outline' | 'document';
/** 메모의 체크 목록 한 줄 */
export interface NoteSource {
  key: string;
  material: CommentMaterial;
  group: SourceGroup;
  kind: SourceKind;
  isChecked: boolean;
}
/** `@`는 이 문서의 서재, `/`는 볼트의 파일 */
export type PickFrom = 'library' | 'vault';
