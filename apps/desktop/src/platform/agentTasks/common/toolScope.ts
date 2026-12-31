import type { ContextItem, SourceId, Target, TaskRequest, Uri } from 'contracts';
import { isInside } from '../../../base/common/path';
import { AppError } from '../../ipc/common/appError';

const READ_ONLY_ROLES: ReadonlySet<ContextItem['role']> = new Set(['reference', 'material', 'rule', 'verify']);
/** 어느 한쪽이 다른 쪽을 품는지 */
const overlaps = (a: Uri, b: Uri): boolean => isInside(a, b) || isInside(b, a);

/** 볼 수 있는 것과 고칠 수 있는 것. 붙인 것의 쓰임으로 정해진다 */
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
  /** 붙인 재료. 비면 볼 수 있는 것 모두 */
  get materials(): readonly Target[] {
    return this.request.context.filter((item) => item.role === 'material').map((item) => item.target);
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

  /** 고쳐도 되는 문서인지. 「확인할 글」이면 각주와 제안만 된다 */
  requireEdit(uri: Uri, change: { onlyAdds: boolean }): void {
    this.requireRead(uri);
    if (this.request.permission === 'read_only') throw new AppError('denied', '읽기만 허락받았습니다');
    if (this.isHelper) throw new AppError('denied', '보조는 문서를 고칠 수 없습니다', { hint: '찾은 것을 맡긴 쪽에 돌려주세요' });
    const items = this.itemsOf(uri);
    if (this.hasCreated(uri) && !items.some((item) => READ_ONLY_ROLES.has(item.role))) return;
    const editable = items.some((item) => item.role === 'edit');
    if (!editable && items.some((item) => item.role === 'verify') && !change.onlyAdds) throw new AppError('denied', '확인할 글이라 본문은 고칠 수 없습니다', { hint: '각주(addFootnote)나 제안(as: suggestion)으로 남기세요' });
    if (!editable && items.some((item) => ['reference', 'material', 'rule'].includes(item.role))) throw new AppError('denied', '참고하라고 붙인 문서라 고칠 수 없습니다');
    if (items.length === 0 && this.request.context.some((item) => item.role === 'edit')) throw new AppError('denied', '고칠 곳으로 고른 문서가 아닙니다');
  }
  /** 파일째로 옮기거나 버려도 되는지. 버리면 문서 안에서 사람이 뺀 자리도 함께 없어진다 */
  requireFileChange(uri: Uri, { removes }: { removes: boolean }): void {
    this.requireRead(uri);
    if (this.isHelper) throw new AppError('denied', '보조는 파일을 바꿀 수 없습니다', { hint: '찾은 것을 맡긴 쪽에 돌려주세요' });
    if (this.excluded.some((target) => target.uri !== null && (removes || target.anchor === null) && overlaps(target.uri, uri))) throw new AppError('denied', `사람이 뺀 문서입니다: ${uri}`);
  }
  /** 사람이 마음껏 바꾸라고 맡긴 것인지. 참고로 붙였거나, 고칠 곳을 따로 골랐으면 아니다. 그때는 묻는다 */
  isEntrusted(uri: Uri): boolean {
    if (this.hasCreated(uri)) return true;
    if (!this.canRead(uri) || this.excluded.some((target) => target.uri !== null && overlaps(target.uri, uri))) return false;
    const { context } = this.request;
    if (context.some(({ role, target }) => READ_ONLY_ROLES.has(role) && target.uri !== null && overlaps(target.uri, uri))) return false;
    return !context.some(({ role }) => role === 'edit') || this.itemsOf(uri).some(({ role }) => role === 'edit');
  }
  /** 고칠 곳으로 블록을 골랐으면 그 블록들. 문서 전체면 null */
  editTargets(uri: Uri): readonly Target[] | null {
    if (this.hasCreated(uri)) return null;
    const items = this.itemsOf(uri).filter((item) => item.role === 'edit');
    return items.length === 0 || items.some((item) => item.target.anchor === null) ? null : items.map((item) => item.target);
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
