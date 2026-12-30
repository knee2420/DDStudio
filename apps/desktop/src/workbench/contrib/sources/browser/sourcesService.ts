import type { ImageId, Piece, SourceId, SourceInfo, Uri, UserFix } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { AddSource, AddWebPage, CorrectSource, ISourcesService, KeepSource, ListOutsideSources, LoadSource, ReadImage, ReadSource, ReadSourceText, RemoveSource, SourceChanged, type SourceKey, type SourceState } from '../common/sources';

const NONE = new ObservableValue<SourceState | null>(null);

class SourcesService extends Disposable implements ISourcesService {
  readonly outside = new ObservableValue<readonly SourceInfo[]>([]);
  private readonly states = new Map<string, { key: SourceKey; state: ObservableValue<SourceState | null>; asked: number }>();
  private readonly images = new Map<string, Promise<string>>();

  constructor(
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
  ) {
    super();
    const refreshOutside = () => void channel.call(ListOutsideSources, {}).then(({ sources }) => this.outside.set(sources)).catch(onUnexpectedError);
    const reset = () => {
      this.clearImages();
      for (const entry of this.states.values()) this.load(entry);
      refreshOutside();
    };
    this.register(workspaces.onDidOpen(reset));
    if (workspaces.state.get().current) refreshOutside();
    this.register(
      channel.on(SourceChanged, ({ refs, what }) => {
        if (what === 'source') refreshOutside();
        const ids = new Set(refs.map((ref) => ref.id));
        for (const entry of this.states.values()) {
          const { key, state } = entry;
          const loaded = state.get();
          const own = loaded?.source?.sourceId;
          const known = [...(loaded?.marks.map((mark) => mark.markId) ?? []), ...(loaded?.claims.map((claim) => claim.claimId) ?? [])];
          // 아직 자료로 등록되지 않은 문서도 이제 등록됐을 수 있다
          if ((key.uri !== null && (ids.has(key.uri) || own === undefined)) || (key.sourceId !== null && ids.has(key.sourceId)) || (own !== undefined && ids.has(own)) || known.some((id) => ids.has(id))) this.load(entry);
        }
      }),
    );
    this.register({ dispose: () => this.clearImages() });
  }

  stateOf(key: SourceKey): IObservable<SourceState | null> {
    if (key.uri === null && key.sourceId === null) return NONE;
    const id = key.uri !== null ? `uri:${key.uri}` : `source:${key.sourceId}`;
    let entry = this.states.get(id);
    if (!entry) {
      this.states.set(id, (entry = { key, state: new ObservableValue<SourceState | null>(null), asked: 0 }));
      this.load(entry);
    }
    return entry.state;
  }
  private load(entry: { key: SourceKey; state: ObservableValue<SourceState | null>; asked: number }): void {
    const { key, state } = entry;
    const asked = (entry.asked += 1);
    void this.channel.call(LoadSource, { target: { ...key, label: '' } }).then(
      // 늦게 온 옛 답으로 덮지 않는다
      (loaded) => entry.asked === asked && state.set(loaded),
      () => entry.asked === asked && state.set(null),
    );
  }

  async add(files: readonly File[] | null): Promise<readonly SourceInfo[]> {
    if (files === null) return (await this.channel.call(AddSource, { pick: true })).sources;
    const added: SourceInfo[] = [];
    for (const file of files) added.push(...(await this.channel.call(AddSource, { pick: false, name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })).sources);
    return added;
  }
  async addPage(page: { url: string; html: string; text: string }): Promise<SourceInfo> {
    return (await this.channel.call(AddWebPage, page)).source;
  }
  async remove(sourceId: SourceId): Promise<void> {
    await this.channel.call(RemoveSource, { sourceId });
  }
  async pieces(sourceId: SourceId, page: number | null): Promise<readonly Piece[]> {
    return (await this.channel.call(ReadSource, { sourceId, page })).pieces;
  }
  async text({ uri, sourceId }: SourceKey, max?: number): Promise<string> {
    return (await this.channel.call(ReadSourceText, { uri, sourceId, max: max ?? null })).text;
  }
  async correct(fix: UserFix): Promise<void> {
    await this.channel.call(CorrectSource, { fix });
  }
  async keep(sourceId: SourceId): Promise<Uri> {
    return (await this.channel.call(KeepSource, { sourceId })).uri;
  }
  image(imageId: ImageId, width?: number): Promise<string> {
    const id = `${imageId}@${width ?? ''}`;
    let image = this.images.get(id);
    if (!image) {
      image = this.channel.call(ReadImage, { imageId, width: width ?? null }).then(({ bytes }) => URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' })));
      image.catch(() => this.images.delete(id));
      this.images.set(id, image);
    }
    return image;
  }
  private clearImages(): void {
    for (const image of this.images.values()) void image.then((url) => URL.revokeObjectURL(url), () => undefined);
    this.images.clear();
  }
}
registerSingleton(ISourcesService, SourcesService, [IWorkbenchChannel, IWorkspaceService]);
