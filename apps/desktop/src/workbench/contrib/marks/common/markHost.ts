import type { Link, Mark, MarkId, MarkSet, MarkSetId, SourceId } from 'contracts';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';

export const IMarkHostService = createServiceIdentifier<IMarkHostService>('markHostService');
/** 마킹과 이은 것을 보관한다 */
export interface IMarkHostService {
  /** 비우면 작업 폴더의 것 모두 */
  sets(sourceIds?: readonly SourceId[]): Promise<MarkSet[]>;
  getSet(markSetId: MarkSetId): Promise<MarkSet>;
  putSet(set: MarkSet): Promise<void>;
  marksOf(filter: { sourceId?: SourceId; markSetId?: MarkSetId }): Promise<Mark[]>;
  getMarks(ids: readonly MarkId[]): Promise<Mark[]>;
  putMarks(marks: readonly Mark[]): Promise<void>;
  removeMarks(ids: readonly MarkId[]): Promise<void>;
  /** 이 번호들에 이어진 것 */
  linksOf(ids: readonly string[]): Promise<Link[]>;
  putLinks(links: readonly Link[]): Promise<void>;
  removeLinks(ids: readonly string[]): Promise<void>;
}
