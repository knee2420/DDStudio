import type { ContextItem, SourceId, Target, TaskRequest, Uri } from 'contracts';
import { isInside } from '../../../base/common/path';
import { AppError } from '../../ipc/common/appError';

/** 어느 한쪽이 다른 쪽을 품는지 */
const overlaps = (a: Uri, b: Uri): boolean => isInside(a, b) || isInside(b, a);

/** 볼 수 있는 것과 고칠 수 있는 것. 붙인 것의 범위와 권한으로 정해진다 */
export class ToolScope {
  constructor(
    private readonly request: TaskRequest,
    private readonly excluded: readonly Target[],
    /** 보조는 내 문서를 고치지 못한다 */
    private readonly isHelper: boolean,
    /** 이 일에서 새로 만든 문서는 본문 편집도 이어서 할 수 있다 */
    private readonly created: ReadonlySet<Uri> = new Set(),
  ) {}

  /** 비면 작업 폴더 전체 */
  get folders(): readonly Uri[] {
    return this.request.scope.uris;
  }
  /** 붙인 자료. 비면 볼 수 있는 것 모두 */
  get materials(): readonly Target[] {
    return this.request.context.map((item) => item.target);
  }

  canRead(uri: Uri): boolean {
    const { uris, onlyListed } = this.request.scope;
    // 맡기면서 붙인 문서나 이 일에서 새로 만든 문서는 범위 밖이라도 볼 수 있다
    return (
      this.hasCreated(uri) ||
      (uris.length === 0 && !onlyListed) ||
      uris.some((folder) => isInside(uri, folder)) ||
      this.request.context.some((item) => item.target.uri !== null && isInside(uri, item.target.uri))
    );
  }
  requireRead(uri: Uri): void {
    if (uri.split('/').includes('..')) throw new AppError('outside', '작업 폴더 밖입니다');
    if (!this.canRead(uri)) throw new AppError('denied', `맡긴 범위에 없는 문서입니다: ${uri}`, { hint: '사람이 붙인 문서와 폴더 안에서만 보세요' });
  }
  canUseSource({ sourceId, uri }: { sourceId: SourceId; uri: Uri | null }, fetchedHere: boolean): boolean {
    return fetchedHere || this.request.scope.sourceIds.includes(sourceId) || this.request.context.some((item) => item.target.sourceId === sourceId) || (uri !== null && this.canRead(uri));
  }

  /** 고쳐도 되는 문서인지. 읽기 전용 권한이거나 보조가 아니면 범위 안의 문서는 고칠 수 있다 */
  requireEdit(uri: Uri, _change: { onlyAdds: boolean }): void {
    this.requireRead(uri);
    if (this.request.permission === 'read_only') throw new AppError('denied', '읽기만 허락받았습니다');
    if (this.isHelper) throw new AppError('denied', '보조는 문서를 고칠 수 없습니다', { hint: '찾은 것을 맡긴 쪽에 돌려주세요' });
  }
  /** 파일째로 옮기거나 버려도 되는지. 버리면 문서 안에서 사람이 뺀 자리도 함께 없어진다 */
  requireFileChange(uri: Uri, { removes }: { removes: boolean }): void {
    this.requireRead(uri);
    if (this.isHelper) throw new AppError('denied', '보조는 파일을 바꿀 수 없습니다', { hint: '찾은 것을 맡긴 쪽에 돌려주세요' });
    if (this.excluded.some((target) => target.uri !== null && (removes || target.anchor === null) && overlaps(target.uri, uri))) throw new AppError('denied', `사람이 뺀 문서입니다: ${uri}`);
  }
  /** 맡긴 범위 안의 대상인지. 범위 밖이거나 사람이 뺀 문서이면 아니다 */
  isEntrusted(uri: Uri): boolean {
    if (this.hasCreated(uri)) return true;
    return this.canRead(uri) && !this.excluded.some((target) => target.uri !== null && overlaps(target.uri, uri));
  }
  /** 문서 안에서 특정 블록을 골랐으면 그 블록들. 문서 전체면 null */
  editTargets(uri: Uri): readonly Target[] | null {
    if (this.hasCreated(uri)) return null;
    const items = this.itemsOf(uri);
    if (items.some((item) => item.kind === 'document' && item.target.anchor === null)) return null;
    const picks = items.filter((item) => item.kind === 'selection' && item.target.anchor !== null);
    return picks.length === 0 ? null : picks.map((item) => item.target);
  }
  /** 이 일에서 새로 만든 것인지 */
  hasCreated(uri: Uri): boolean {
    for (const item of this.created) if (isInside(uri, item)) return true;
    return false;
  }
  /** 사람이 뺀 자리 */
  excludedIn(uri: Uri): readonly Target[] {
    return this.excluded.filter((target) => target.uri === uri);
  }
  private itemsOf(uri: Uri): readonly ContextItem[] {
    return this.request.context.filter((item) => item.target.uri !== null && isInside(uri, item.target.uri));
  }
}
