import type { Uri } from 'contracts';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import type { ReadMaterial } from '../../materials/common/materials';

/** 글을 쓸 때 늘 함께 보내는 것 */
export interface WritingGuide {
  title: string;
  /** 참고할 자료의 글 */
  materials?: readonly { title: string; text: string }[];
}
export const IWritingGuides = createServiceIdentifier<IWritingGuides>('writingGuides');
export interface IWritingGuides {
  of(uri: Uri): Promise<WritingGuide>;
  /** 이 문서의 서재에서 체크한 자료 */
  materialsOf(uri: Uri): Promise<ReadMaterial[]>;
}
