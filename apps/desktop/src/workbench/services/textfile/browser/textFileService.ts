import type { FileChange, Uri, Version } from 'contracts';
import { Debouncer, Sequencer } from '../../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle';
import { isInside } from '../../../../base/common/path';
import { isMarkdown } from '../../../../editor/common/editorRegistry';
import { ensureMarkdownEngine } from '../../../../editor/common/markdownEngine';
import type { TextChange } from '../../../../editor/common/textModel';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { ILifecycleService } from '../../../../platform/lifecycle/common/lifecycle';
import { documentFlow, ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { mergePreferring, mergeText } from '../../../../platform/textMerge/common/textMerge';
import { IFileService } from '../../files/common/fileService';
import { IWorkspaceService } from '../../workspace/common/workspace';
import { ITextFileService, type ITextFileModel, type TextFileReference } from '../common/textfiles';
import { TextFileModel } from './textFileModel';

/** 치는 동안에는 쓰지 않고, 이만큼 멈추면 저절로 저장한다 */
const SAVE_DELAY = 600;
const RETRY_DELAY = 4000;

interface Entry {
  model: TextFileModel;
  references: number;
  saving: Debouncer;
}

class TextFileService extends Disposable implements ITextFileService {
  private readonly changed = this.register(new Emitter<TextChange & { uri: Uri }>());
  readonly onDidChange = this.changed.event;
  private readonly saved = this.register(new Emitter<{ uri: Uri; version: Version }>());
  readonly onDidSave = this.saved.event;
  private readonly opened = this.register(new Emitter<ITextFileModel>());
  readonly onDidOpen = this.opened.event;
  private readonly entries = new Map<Uri, Entry>();
  private readonly opening = new Map<Uri, Promise<Entry>>();
  /** 한 문서를 읽고 쓰는 일은 차례로 한다 */
  private readonly sequence = new Sequencer();

  constructor(
    private readonly files: IFileService,
    lifecycle: ILifecycleService,
    workspaces: IWorkspaceService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    this.register(files.onDidChange((changes) => void this.filesChanged(changes).catch(onUnexpectedError)));
    this.register(files.onWillTouch(async (uris) => void (await Promise.all(this.models.filter((model) => uris.some((uri) => isInside(model.uri, uri))).map((model) => this.save(model.uri).catch(() => undefined))))));
    this.register(files.onDidTrash((uris) => {
      for (const { model } of this.entries.values()) if (uris.some((uri) => isInside(model.uri, uri))) this.markDeleted(model);
    }));
    this.register(lifecycle.onWillClose(() => this.saveAll()));
    this.register(
      workspaces.onWillLeave(async () => {
        if (!(await this.saveAll())) throw new AppError('conflict', '저장하지 못한 문서가 있습니다');
      }),
    );
    // 다른 폴더의 글이 새 폴더에 저장되지 않게 놓는다
    this.register(
      workspaces.onDidOpen(() => {
        for (const entry of this.entries.values()) entry.saving.dispose();
        this.entries.clear();
      }),
    );
  }

  get models(): readonly TextFileModel[] {
    return [...this.entries.values()].map((entry) => entry.model);
  }
  get(uri: Uri): TextFileModel | undefined {
    return this.entries.get(uri)?.model;
  }

  async acquire(uri: Uri): Promise<TextFileReference> {
    let entry = this.entries.get(uri);
    if (!entry) {
      let opening = this.opening.get(uri);
      if (!opening) this.opening.set(uri, (opening = this.open(uri).finally(() => this.opening.delete(uri))));
      entry = await opening;
    }
    entry.references += 1;
    const held = entry;
    const release = toDisposable(() => {
      held.references -= 1;
      // 탭을 옮기면 놓자마자 다시 잡으므로 조금 기다렸다가 치운다
      if (held.references === 0) setTimeout(() => void this.close(held).catch(onUnexpectedError), 0);
    });
    return { model: held.model, dispose: release.dispose };
  }

  private async open(uri: Uri): Promise<Entry> {
    const [{ content, version }] = await Promise.all([
      this.telemetry.flows.within(documentFlow(uri)).measure('files.read', () => this.files.read(uri)),
      isMarkdown(uri) ? ensureMarkdownEngine() : Promise.resolve(),
    ]);
    this.telemetry.flows.get(documentFlow(uri))?.set({ chars: content.length });
    const model = new TextFileModel(uri, content, version, (touched) => this.touched(touched));
    const entry: Entry = { model, references: 0, saving: new Debouncer(SAVE_DELAY) };
    model.onDidChange((change) => this.changed.fire({ ...change, uri }));
    this.entries.set(uri, entry);
    this.opened.fire(model);
    return entry;
  }

  private async close(entry: Entry): Promise<void> {
    const { uri } = entry.model;
    if (entry.references > 0 || this.entries.get(uri) !== entry) return;
    if (entry.model.unsaved && entry.model.status.get().kind !== 'deleted') {
      await this.save(uri).catch(() => undefined);
      // 쓰지 못했으면 글을 잃지 않게 그대로 들고 있는다
      if (entry.references > 0 || entry.model.unsaved) return;
    }
    if (this.entries.get(uri) !== entry) return;
    this.entries.delete(uri);
    entry.saving.dispose();
    entry.model.dispose();
  }

  private touched(model: TextFileModel): void {
    const entry = this.entries.get(model.uri);
    const { kind } = model.status.get();
    if (!entry || kind === 'conflict') return;
    if (!model.unsaved) {
      entry.saving.cancel();
      if (kind !== 'saving') model.status.set({ kind: 'saved' });
      return;
    }
    if (kind !== 'saving') model.status.set({ kind: 'edited' });
    entry.saving.schedule(() => this.save(model.uri).catch(() => undefined));
  }

  save(uri: Uri): Promise<Version> {
    return this.sequence.run(uri, async () => {
      const entry = this.entries.get(uri);
      if (!entry) throw new AppError('not_found', `열려 있지 않은 문서입니다: ${uri}`);
      const { model } = entry;
      entry.saving.cancel();
      // 바깥에서 고친 것과 합쳐지면 한 번 더 쓴다. 계속 바뀌는 파일에 매달리지 않게 횟수를 정한다
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (model.status.get().kind === 'conflict') throw new AppError('conflict', '바깥에서 같은 곳을 고쳤습니다. 먼저 골라 주세요');
        if (!model.unsaved && model.version !== null) return model.version;
        const content = model.fileText;
        model.status.set({ kind: 'saving' });
        try {
          const { version } = await this.telemetry.measure('files.write', { attributes: { chars: content.length } }, () => this.files.write(uri, content, model.version));
          model.version = version;
          model.savedText = content;
          model.status.set({ kind: 'saved' });
          this.saved.fire({ uri, version });
          if (model.unsaved) this.touched(model);
          return version;
        } catch (error) {
          if (isAppError(error, 'conflict', 'not_found')) await this.takeExternal(model);
          else {
            model.status.set({ kind: 'failed', error });
            if (AppError.from(error).retryable) setTimeout(() => model.unsaved && this.touched(model), RETRY_DELAY);
            throw error;
          }
        }
      }
      throw new AppError('conflict', '파일이 계속 바뀌어 저장하지 못했습니다', { retryable: true });
    });
  }

  async saveAll(): Promise<boolean> {
    const results = await Promise.allSettled(this.models.filter((model) => model.unsaved && model.status.get().kind !== 'deleted').map((model) => this.save(model.uri)));
    return results.every((result) => result.status === 'fulfilled');
  }

  resolveConflict(uri: Uri, text: string): Promise<void> {
    return this.sequence
      .run(uri, async () => {
        const model = this.get(uri);
        const status = model?.status.get();
        if (!model || status?.kind !== 'conflict') return;
        const { content, version } = status.external;
        const before = model.fileText;
        model.version = version;
        model.savedText = content;
        model.status.set({ kind: 'edited' });
        this.replaceFileText(model, before, text);
        this.touched(model);
      })
      .then(() => this.save(uri))
      .then(() => undefined);
  }

  discard(uri: Uri): Promise<void> {
    return this.sequence.run(uri, async () => {
      const model = this.get(uri);
      if (!model) return;
      const { content, version } = await this.files.read(uri);
      model.version = version;
      model.savedText = content;
      model.baseline = null;
      model.status.set({ kind: 'saved' });
      model.setText(content, { origin: 'file' });
      this.touched(model);
    });
  }

  private async filesChanged(changes: readonly FileChange[]): Promise<void> {
    const touched = this.models.filter((model) => changes.some((change) => isInside(model.uri, change.uri) || (change.oldUri !== null && isInside(model.uri, change.oldUri))));
    await Promise.all(touched.map((model) => this.sequence.run(model.uri, () => this.takeExternal(model))));
  }

  /** 디스크의 글을 받아들인다. 쓰던 글이 있으면 합치고, 같은 곳을 고쳤으면 사람이 고르게 한다 */
  private async takeExternal(model: TextFileModel): Promise<void> {
    let external: { content: string; version: Version };
    try {
      external = await this.files.read(model.uri);
    } catch (error) {
      if (!isAppError(error, 'not_found')) throw error;
      this.markDeleted(model);
      return;
    }
    if (external.version === model.version) return;
    const wasDeleted = model.status.get().kind === 'deleted';
    const local = model.fileText;
    if (external.content !== model.savedText && external.content !== local) {
      const merge = mergeText(model.uri, model.savedText, local, external.content);
      if (merge.text === null) {
        model.status.set({ kind: 'conflict', merge, external });
        return;
      }
      model.version = external.version;
      model.savedText = external.content;
      this.replaceFileText(model, local, merge.text);
    } else {
      model.version = external.version;
      model.savedText = external.content;
    }
    if (wasDeleted || model.status.get().kind === 'conflict') model.status.set({ kind: 'saved' });
    this.touched(model);
  }

  /** 파일에 들어갈 글을 바꾼다. 승인 대기가 있으면 보이는 글에도 같은 변경을 얹는다 */
  private replaceFileText(model: TextFileModel, before: string, after: string): void {
    if (model.baseline === null) {
      model.setText(after, { origin: 'file' });
      return;
    }
    const shown = mergePreferring(model.uri, before, model.text, after, 'local');
    model.baseline = after;
    model.setText(shown, { origin: 'file' });
  }

  private markDeleted(model: TextFileModel): void {
    this.entries.get(model.uri)?.saving.cancel();
    // 사람이 다시 저장하면 새 파일로 만든다
    model.version = null;
    model.status.set({ kind: 'deleted' });
  }
}
registerSingleton(ITextFileService, TextFileService, [IFileService, ILifecycleService, IWorkspaceService, ITelemetryService]);
