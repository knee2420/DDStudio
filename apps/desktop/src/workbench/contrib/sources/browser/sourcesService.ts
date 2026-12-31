import type { ImageId, Piece, SourceId, SourceInfo, Uri, UserFix } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { ObservableValue, type IObservable } from '../../../../base/common/observable';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { AddSource, AddWebPage, AddWebRegion, CorrectSource, ISourcesService, KeepSource, ListOutsideSources, LoadSource, ReadImage, ReadSource, ReadSourceText, RemoveSource, SourceChanged, type BorrowedImage, type SourceKey, type SourceState, type WebRegion } from '../common/sources';

/** 아무도 보지 않는 그림도 이만큼은 둔다. 되돌아오면 바로 보인다 */
const SPARE_IMAGES = 24;
interface HeldImage {
  readonly url: Promise<string>;
  users: number;
  bytes: number;
}

const NONE = new ObservableValue<SourceState | null>(null);

class SourcesService extends Disposable implements ISourcesService {
  readonly outside = new ObservableValue<readonly SourceInfo[]>([]);
  private readonly states = new Map<string, { key: SourceKey; state: ObservableValue<SourceState | null>; asked: number }>();
  private readonly images = new Map<string, HeldImage>();

  constructor(
    private readonly channel: IContractChannel,
    workspaces: IWorkspaceService,
    private readonly telemetry: ITelemetryService,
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
  async addWebRegion(region: WebRegion): Promise<readonly SourceInfo[]> {
    return (await this.channel.call(AddWebRegion, { region })).sources;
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
  image(imageId: ImageId, width?: number): BorrowedImage {
    const id = `${imageId}@${width ?? ''}`;
    const image = this.images.get(id) ?? this.loadImage(id, imageId, width);
    // 마지막에 본 것이 뒤로 가게 한다
    this.images.delete(id);
    this.images.set(id, image);
    image.users += 1;
    let isReturned = false;
    const dispose = () => {
      if (isReturned) return;
      isReturned = true;
      image.users -= 1;
      this.dropSpare();
    };
    return { url: image.url, dispose };
  }
  private loadImage(id: string, imageId: ImageId, width: number | undefined): HeldImage {
    const image: HeldImage = {
      users: 0,
      bytes: 0,
      url: this.channel.call(ReadImage, { imageId, width: width ?? null }).then(({ bytes }) => {
        image.bytes = bytes.byteLength;
        this.measureImages();
        return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
      }),
    };
    image.url.catch(() => this.images.get(id) === image && this.images.delete(id));
    return image;
  }
  private dropSpare(): void {
    const spare = [...this.images].filter(([, { users }]) => users === 0);
    for (const [id, image] of spare.slice(0, Math.max(0, spare.length - SPARE_IMAGES))) this.drop(id, image);
    this.measureImages();
  }
  private drop(id: string, image: HeldImage): void {
    this.images.delete(id);
    void image.url.then((url) => URL.revokeObjectURL(url), () => undefined);
  }
  private clearImages(): void {
    for (const [id, image] of [...this.images]) this.drop(id, image);
  }
  private measureImages(): void {
    if (!this.telemetry.enabled) return;
    const held = [...this.images.values()];
    const kb = held.reduce((sum, { bytes }) => sum + bytes, 0) / 1024;
    this.telemetry.observe('render.images_kb', Number(kb.toFixed(1)), { unit: 'KB', about: { images: held.length, shown: held.filter(({ users }) => users > 0).length } });
  }
}
registerSingleton(ISourcesService, SourcesService, [IWorkbenchChannel, IWorkspaceService, ITelemetryService]);
