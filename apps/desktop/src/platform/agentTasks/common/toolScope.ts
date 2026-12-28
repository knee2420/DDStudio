import type { ContextItem, SourceId, Target, TaskRequest, Uri } from 'contracts';
import { isInside } from '../../../base/common/path';
import { AppError } from '../../ipc/common/appError';

/** 볼 수 있는 것과 고칠 수 있는 것. 붙인 것의 쓰임으로 정해진다 */
export class ToolScope {
  constructor(
    private readonly request: TaskRequest,
    private readonly excluded: readonly Target[],
    /** 보조는 내 문서를 고치지 못한다 */
    private readonly isHelper: boolean,
  ) {}

  /** 비면 작업 폴더 전체 */
  get folders(): readonly Uri[] {
    return this.request.scope.uris;
  }
  /** 붙인 재료. 비면 볼 수 있는 것 모두 */
  get materials(): readonly Target[] {
    return this.request.context.filter((item) => item.role === 'material').map((item) => item.target);
  }

  canRead(uri: Uri): boolean {
    const { uris, onlyListed } = this.request.scope;
    // 맡기면서 붙인 문서는 범위 밖이라도 볼 수 있다
    return (uris.length === 0 && !onlyListed) || uris.some((folder) => isInside(uri, folder)) || this.request.context.some((item) => item.target.uri !== null && isInside(uri, item.target.uri));
  }
  requireRead(uri: Uri): void {
    if (uri.split('/').includes('..')) throw new AppError('outside', '작업 폴더 밖입니다');
    if (!this.canRead(uri)) throw new AppError('denied', `맡긴 범위에 없는 문서입니다: ${uri}`, { hint: '사람이 붙인 문서와 폴더 안에서만 보세요' });
  }
  canUseSource({ sourceId, uri }: { sourceId: SourceId; uri: Uri | null }, fetchedHere: boolean): boolean {
    return fetchedHere || this.request.scope.sourceIds.includes(sourceId) || this.request.context.some((item) => item.target.sourceId === sourceId) || (uri !== null && this.canRead(uri));
  }

  /** 고쳐도 되는 문서인지. 「확인할 글」이면 각주와 제안만 된다 */
  requireEdit(uri: Uri, change: { onlyAdds: boolean }): void {
    this.requireRead(uri);
    if (this.request.permission === 'read_only') throw new AppError('denied', '읽기만 허락받았습니다');
    if (this.isHelper) throw new AppError('denied', '보조는 문서를 고칠 수 없습니다', { hint: '찾은 것을 맡긴 쪽에 돌려주세요' });
    const items = this.itemsOf(uri);
    const editable = items.some((item) => item.role === 'edit');
    if (!editable && items.some((item) => item.role === 'verify') && !change.onlyAdds) throw new AppError('denied', '확인할 글이라 본문은 고칠 수 없습니다', { hint: '각주(addFootnote)나 제안(as: suggestion)으로 남기세요' });
    if (!editable && items.some((item) => ['reference', 'material', 'rule'].includes(item.role))) throw new AppError('denied', '참고하라고 붙인 문서라 고칠 수 없습니다');
    if (items.length === 0 && this.request.context.some((item) => item.role === 'edit')) throw new AppError('denied', '고칠 곳으로 고른 문서가 아닙니다');
  }
  /** 고칠 곳으로 블록을 골랐으면 그 블록들. 문서 전체면 null */
  editTargets(uri: Uri): readonly Target[] | null {
    const items = this.itemsOf(uri).filter((item) => item.role === 'edit');
    return items.length === 0 || items.some((item) => item.target.anchor === null) ? null : items.map((item) => item.target);
  }
  /** 사람이 뺀 자리 */
  excludedIn(uri: Uri): readonly Target[] {
    return this.excluded.filter((target) => target.uri === uri);
  }
  private itemsOf(uri: Uri): readonly ContextItem[] {
    return this.request.context.filter((item) => item.target.uri !== null && isInside(uri, item.target.uri));
  }
}
