import type { CommentMaterial, Uri } from 'contracts';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

/** 모델에게 보낼 만큼 읽은 자료 */
export interface ReadMaterial {
  material: CommentMaterial;
  text: string;
}

/** 작업 폴더에서 글을 찾고 읽는 곳. 짧게 물을 때 근거로 쓴다 */
export const IMaterialService = createServiceIdentifier<IMaterialService>('materialService');
export interface IMaterialService {
  /** 말이 나오는 문서를 많이 맞는 것부터. except는 뺀다 */
  find(question: string, options: { except: Uri | null; max: number; signal?: AbortSignal }): Promise<ReadMaterial[]>;
  /** 적힌 것의 글. 옮겨 적은 글이 있으면 그것, 없으면 처음부터 max까지 */
  read(material: CommentMaterial, max?: number): Promise<ReadMaterial>;
  /** 이름으로 고르기 */
  search(query: string): Promise<CommentMaterial[]>;
}
