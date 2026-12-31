import type { Uri } from 'contracts';
import { Emitter, onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { isTextFile } from '../../../../platform/files/common/files';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWorkbenchChannel } from '../../../../platform/ipc/common/channels';
import type { IContractChannel } from '../../../../platform/ipc/common/ipc';
import { IFileService } from '../../../services/files/common/fileService';
import { ITextFileService } from '../../../services/textfile/common/textfiles';
import { DocumentVersionsChanged, IDocumentVersionsService, ListDocumentVersions, MoveDocumentVersions, ReadDocumentVersion, RenameDocumentVersion, SaveDocumentVersion, type DocumentVersionInfo, type SavedVersion } from '../common/documentVersions';

class DocumentVersionsService extends Disposable implements IDocumentVersionsService {
  private readonly changed = this.register(new Emitter<Uri | null>());
  readonly onDidChange = this.changed.event;

  constructor(
    private readonly channel: IContractChannel,
    private readonly texts: ITextFileService,
    files: IFileService,
  ) {
    super();
    this.register(channel.on(DocumentVersionsChanged, ({ uri }) => this.changed.fire(uri)));
    this.register(files.onDidMove(({ from, to }) => void channel.call(MoveDocumentVersions, { from, to }).catch(onUnexpectedError)));
  }

  async list(uri: Uri): Promise<readonly DocumentVersionInfo[]> {
    return (await this.channel.call(ListDocumentVersions, { uri })).versions;
  }
  async save(uri: Uri, label?: string): Promise<SavedVersion> {
    if (!isTextFile(uri)) throw new AppError('invalid', '글로 된 문서만 버전으로 남길 수 있습니다');
    const reference = await this.texts.acquire(uri);
    try {
      await this.texts.save(uri);
      return await this.channel.call(SaveDocumentVersion, { uri, content: reference.model.fileText, label: label?.trim() || null });
    } finally {
      reference.dispose();
    }
  }
  async read(uri: Uri, id: string): Promise<string> {
    return (await this.channel.call(ReadDocumentVersion, { uri, id })).content;
  }
  async rename(uri: Uri, id: string, label: string): Promise<void> {
    await this.channel.call(RenameDocumentVersion, { uri, id, label });
  }

  async replace(uri: Uri, expected: string, next: string): Promise<void> {
    const reference = await this.texts.acquire(uri);
    const { model } = reference;
    try {
      if (model.baseline !== null) throw new AppError('conflict', '에이전트가 고친 곳을 먼저 승인하거나 거절해 주세요');
      if (model.text !== expected) throw new AppError('text_changed', '그사이 글이 바뀌어 그대로 두었습니다');
      model.setText(next, { origin: 'review' });
      await this.texts.save(uri);
    } finally {
      reference.dispose();
    }
  }
  async restore(uri: Uri, id: string): Promise<boolean> {
    const content = await this.read(uri, id);
    const reference = await this.texts.acquire(uri);
    try {
      const before = reference.model.text;
      if (before === content) return false;
      await this.replace(uri, before, content);
      return true;
    } finally {
      reference.dispose();
    }
  }
}
registerSingleton(IDocumentVersionsService, DocumentVersionsService, [IWorkbenchChannel, ITextFileService, IFileService]);
