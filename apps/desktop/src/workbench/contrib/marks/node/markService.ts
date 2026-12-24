import { Link, Mark, MarkSet, type MarkId, type MarkSetId, type Piece, type SourceId } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { ISourceHostService } from '../../sources/common/sourceHost';
import { IMarkHostService } from '../common/markHost';
import { placeMark } from '../common/placeMark';

class MarkHostService extends Disposable implements IMarkHostService {
  private readonly setStore;
  private readonly markStore;
  private readonly linkStore;

  constructor(
    database: IDatabase,
    workspaces: IWorkspaceHostService,
    private readonly sources: ISourceHostService,
  ) {
    super();
    const { mark_sets, marks, links } = database.records;
    this.setStore = new RecordStore(mark_sets, MarkSet, workspaces, (set) => ({ id: set.markSetId, keys: { task_id: set.taskId } }));
    this.markStore = new RecordStore(marks, Mark, workspaces, (mark) => ({ id: mark.markId, keys: { mark_set_id: mark.markSetId, source_id: mark.sourceId } }));
    this.linkStore = new RecordStore(links, Link, workspaces, (link) => ({ id: link.linkId, keys: { from_id: link.from.id, to_id: link.to.id } }));
    this.register(sources.onDidChangePieces(({ sourceId }) => void this.replace(sourceId).catch(onUnexpectedError)));
  }

  async sets(sourceIds?: readonly SourceId[]): Promise<MarkSet[]> {
    const sets = await this.setStore.list();
    return sourceIds ? sets.filter((set) => set.sourceIds.some((id) => sourceIds.includes(id))) : sets;
  }
  async getSet(markSetId: MarkSetId): Promise<MarkSet> {
    const set = await this.setStore.get(markSetId);
    if (!set) throw new AppError('not_found', '없는 마킹 벌입니다');
    return set;
  }
  async putSet(set: MarkSet): Promise<void> {
    await this.setStore.put(set);
    this.sources.notify('marks', set.sourceIds.map((id) => ({ kind: 'source', id })));
  }
  marksOf({ sourceId, markSetId }: { sourceId?: SourceId; markSetId?: MarkSetId }): Promise<Mark[]> {
    return this.markStore.list({ keys: { ...(sourceId !== undefined && { source_id: sourceId }), ...(markSetId !== undefined && { mark_set_id: markSetId }) } });
  }
  getMarks(ids: readonly MarkId[]): Promise<Mark[]> {
    return this.markStore.getMany(ids);
  }
  async putMarks(marks: readonly Mark[]): Promise<void> {
    if (marks.length === 0) return;
    await this.markStore.put(...marks);
    this.changed(marks);
  }
  async removeMarks(ids: readonly MarkId[]): Promise<void> {
    if (ids.length === 0) return;
    const marks = await this.getMarks(ids);
    await this.markStore.remove({ ids });
    const links = await this.linksOf(ids);
    await this.putLinks(links.map((link) => ({ ...link, state: 'broken' })));
    this.changed(marks);
  }
  private changed(marks: readonly Mark[]): void {
    this.sources.notify('marks', [...marks.map((mark) => ({ kind: 'mark' as const, id: mark.markId })), ...[...new Set(marks.map((mark) => mark.sourceId))].map((id) => ({ kind: 'source' as const, id }))]);
  }

  async linksOf(ids: readonly string[]): Promise<Link[]> {
    const found = await Promise.all([...new Set(ids)].flatMap((id) => [this.linkStore.list({ keys: { from_id: id } }), this.linkStore.list({ keys: { to_id: id } })]));
    return [...new Map(found.flat().map((link) => [link.linkId, link])).values()];
  }
  async putLinks(links: readonly Link[]): Promise<void> {
    if (links.length === 0) return;
    await this.linkStore.put(...links);
    this.sources.notify('links', links.flatMap((link) => [link.from, link.to]));
  }
  async removeLinks(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const links = await this.linkStore.getMany(ids);
    await this.linkStore.remove({ ids });
    this.sources.notify('links', links.flatMap((link) => [link.from, link.to]));
  }

  /** 자료의 글이 바뀌면 그 위의 마킹을 다시 맞춘다 */
  private async replace(sourceId: SourceId): Promise<void> {
    const marks = await this.marksOf({ sourceId });
    if (marks.length === 0) return;
    const pieces: Piece[] = await this.sources.pieces(sourceId);
    const { info } = await this.sources.get(sourceId);
    // 아직 다 읽지 않았으면 못 찾은 것을 「잃음」으로 치지 않는다
    const allRead = info.pages > 0 && info.pagesRead + info.pagesFailed >= info.pages;
    const placed = marks.map((mark) => placeMark(mark, pieces, allRead));
    await this.putMarks(placed.filter((mark, index) => mark !== marks[index]));
  }
}
registerSingleton(IMarkHostService, MarkHostService, [IDatabase, IWorkspaceHostService, ISourceHostService]);
