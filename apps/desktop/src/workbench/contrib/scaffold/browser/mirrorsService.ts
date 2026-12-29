import type { Uri } from 'contracts';
import { keepIds, readHeadings, renameHeading } from 'scaffold-sync';
import { Debouncer } from '../../../../base/common/async';
import { onUnexpectedError } from '../../../../base/common/event';
import { createId } from '../../../../base/common/ids';
import { Disposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { isInside, movedPath } from '../../../../base/common/path';
import { readBlocks } from '../../../../editor/common/documentText';
import { applyOperations } from '../../../../editor/common/editOperations';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IFileService } from '../../../services/files/common/fileService';
import { WorkspaceRecords } from '../../../services/records/browser/workspaceRecords';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { IMirrorsService, MirrorRecords, type Mirror } from '../common/scaffold';

const WAIT_MS = 400;

/** 한쪽의 제목을 고치면 다른 쪽에도 적는다. 본문은 옮기지 않는다 */
class MirrorsService extends Disposable implements IMirrorsService {
  private readonly records: WorkspaceRecords<typeof MirrorRecords.schema>;
  /** 멈춘 뒤에 맞춘다. 치는 동안의 처음 글을 들고 있는다 */
  private readonly before = new Map<Uri, string>();
  private readonly waiting = this.register(new Debouncer(WAIT_MS));

  constructor(channel: IContractChannel, workspaces: IWorkspaceService, private readonly texts: ITextFileService, files: IFileService, private readonly entitlements: IEntitlementService, private readonly telemetry?: ITelemetryService) {
    super();
    this.records = this.register(new WorkspaceRecords(channel, workspaces, MirrorRecords, (mirror) => mirror.mirrorId));
    this.register(
      files.onDidMove(({ from, to }) => {
        const follow = (uri: Uri) => (isInside(uri, from) ? movedPath(uri, from, to) : uri);
        const moved = this.all.get().filter(({ outlineUri, documentUri }) => isInside(outlineUri, from) || isInside(documentUri, from));
        void this.records.save(...moved.map((mirror) => ({ ...mirror, outlineUri: follow(mirror.outlineUri), documentUri: follow(mirror.documentUri) }))).catch(onUnexpectedError);
      }),
    );
    this.register(
      texts.onDidChange(({ uri, previous }) => {
        if (!this.all.get().some(({ outlineUri, documentUri }) => outlineUri === uri || documentUri === uri)) return;
        if (!this.before.has(uri)) this.before.set(uri, previous);
        this.waiting.schedule(() => this.sync());
      }),
    );
  }
  get all(): IObservable<readonly Mirror[]> {
    return this.records.all;
  }
  add(mirrors: readonly Omit<Mirror, 'mirrorId'>[]): Promise<void> {
    return this.records.save(...mirrors.map((mirror) => ({ ...mirror, mirrorId: createId('mirror') })));
  }

  private async sync(): Promise<void> {
    const changed = [...this.before];
    this.before.clear();
    // 요금제가 내려가면 이어 둔 것은 남기고 맞추기만 멈춘다
    if (!this.entitlements.has('scaffold')) return;
    const work = async () => {
      for (const [uri, previous] of changed) {
        const text = this.texts.get(uri)?.text;
        if (text === undefined) continue;
        if (isMarkdown(uri)) await this.fromDocument(uri, previous, text);
        else if (isOutline(uri)) await this.fromOutline(uri, text);
      }
    };
    await (this.telemetry ? this.telemetry.measure('features.scaffold.sync', { attributes: { docs: changed.length } }, work) : work());
  }
  private async fromDocument(uri: Uri, previous: string, text: string): Promise<void> {
    const old = readHeadings(previous);
    const now = new Map(keepIds(old, readHeadings(text), () => createId('new')).map(({ id, title }) => [id, title]));
    const used = new Set<string>();
    for (const mirror of this.all.get().filter(({ documentUri }) => documentUri === uri)) {
      const heading = old.find(({ id, title }) => title === mirror.text && !used.has(id));
      if (!heading) continue;
      used.add(heading.id);
      const title = now.get(heading.id);
      if (title === undefined || title === mirror.text || title === '') continue;
      const isDone = await this.edit(mirror.outlineUri, (outline) => (readBlocks(mirror.outlineUri, outline).some((block) => block.nodeId === mirror.nodeId && block.text === mirror.text) ? applyOperations(mirror.outlineUri, outline, [{ op: 'replaceText', nodeId: mirror.nodeId, find: mirror.text, replace: title, nth: 1 }]) : null));
      if (isDone) await this.records.save({ ...mirror, text: title });
    }
  }
  private async fromOutline(uri: Uri, text: string): Promise<void> {
    const blocks = new Map(readBlocks(uri, text).map((block) => [block.nodeId, block.text]));
    for (const mirror of this.all.get().filter(({ outlineUri }) => outlineUri === uri)) {
      const title = blocks.get(mirror.nodeId);
      if (title === undefined || title === mirror.text || title.trim() === '') continue;
      const isDone = await this.edit(mirror.documentUri, (markdown) => {
        const heading = readHeadings(markdown).find((each) => each.title === mirror.text);
        return heading ? renameHeading(markdown, heading.id, title).markdown : null;
      });
      if (isDone) await this.records.save({ ...mirror, text: title });
    }
  }
  /** 고칠 자리가 없으면(지웠거나 양쪽을 다르게 고침) 그대로 둔다 */
  private async edit(uri: Uri, change: (text: string) => string | null): Promise<boolean> {
    try {
      const reference = await this.texts.acquire(uri);
      try {
        const next = change(reference.model.text);
        if (next === null) return false;
        reference.model.setText(next, { origin: 'person' });
        // 열려 있지 않은 문서는 놓기 전에 적는다
        await this.texts.save(uri);
        return true;
      } finally {
        reference.dispose();
      }
    } catch (error) {
      onUnexpectedError(error);
      return false;
    }
  }
}
registerSingleton(IMirrorsService, MirrorsService, [IWorkbenchChannel, IWorkspaceService, ITextFileService, IFileService, IEntitlementService, ITelemetryService]);
