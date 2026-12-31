import { join } from 'node:path';
import type { Uri } from 'contracts';
import { createDocumentVersions, type DocumentVersion, type DocumentVersions } from 'version-control';
import { createDocumentStorage } from 'version-control/node';
import { Emitter } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { IEnvironmentService } from '../../../../platform/environment/common/environment';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';

import { IWorkspaceHostService, type HostWorkspace } from '../../../../platform/workspaces/common/workspaces';
import { DocumentVersionsChanged, IDocumentVersionsHostService, ListDocumentVersions, MoveDocumentVersions, ReadDocumentVersion, RenameDocumentVersion, SaveDocumentVersion, type DocumentVersionInfo, type SavedVersion } from '../common/documentVersions';

const toInfo = ({ id, label, createdAt }: DocumentVersion): DocumentVersionInfo => ({ id, label, createdAt });

/** 작업 폴더마다 문서의 버전을 앱의 보관 폴더에 둔다. 커밋의 보관 폴더와 섞지 않는다 */
class DocumentVersionsHostService extends Disposable implements IDocumentVersionsHostService {
  private readonly changed = this.register(new Emitter<Uri | null>());
  readonly onDidChange = this.changed.event;
  private engine: DocumentVersions | null = null;

  constructor(workspaces: IWorkspaceHostService, environment: IEnvironmentService) {
    super();
    const open = (workspace: HostWorkspace | null) => {
      this.engine = workspace && createDocumentVersions(createDocumentStorage(join(environment.documentVersionsPath, workspace.id)));
    };
    this.register(workspaces.onDidChange(open));
    open(workspaces.current);
  }
  private require(): DocumentVersions {
    if (!this.engine) throw new AppError('not_found', '열린 작업 폴더가 없습니다');
    return this.engine;
  }

  async list(uri: Uri): Promise<DocumentVersionInfo[]> {
    return (await this.require().list(uri)).map(toInfo);
  }
  async save(uri: Uri, content: string, label: string | null): Promise<SavedVersion> {
    const { version, outcome } = await this.require().save(uri, content, label === null ? {} : { label });
    if (outcome !== 'same') this.changed.fire(uri);
    return { version: toInfo(version), outcome };
  }
  async read(uri: Uri, id: string): Promise<string> {
    const content = await this.require().read(uri, id);
    if (typeof content !== 'string') throw new AppError('invalid', `글로 읽을 수 없는 버전입니다: ${uri}`);
    return content;
  }
  async rename(uri: Uri, id: string, label: string): Promise<DocumentVersionInfo> {
    const version = await this.require().rename(uri, id, label);
    this.changed.fire(uri);
    return toInfo(version);
  }
  async move(from: Uri, to: Uri): Promise<void> {
    await this.require().move(from, to);
    this.changed.fire(null);
  }
}
registerSingleton(IDocumentVersionsHostService, DocumentVersionsHostService, [IWorkspaceHostService, IEnvironmentService]);

class DocumentVersionsHost extends Disposable {
  constructor(channel: IWindowChannel, versions: IDocumentVersionsHostService) {
    super();
    this.register(versions.onDidChange((uri) => channel.notify(DocumentVersionsChanged, { uri })));
    this.register(channel.handle(ListDocumentVersions, async ({ uri }) => ({ versions: await versions.list(uri) })));
    this.register(channel.handle(SaveDocumentVersion, ({ uri, content, label }) => versions.save(uri, content, label)));
    this.register(channel.handle(ReadDocumentVersion, async ({ uri, id }) => ({ content: await versions.read(uri, id) })));
    this.register(channel.handle(RenameDocumentVersion, async ({ uri, id, label }) => ({ version: await versions.rename(uri, id, label) })));
    this.register(channel.handle(MoveDocumentVersions, async ({ from, to }) => {
      await versions.move(from, to);
      return {};
    }));
  }
}
hostContributions.register('documentVersions', DocumentVersionsHost, [IWindowChannel, IDocumentVersionsHostService]);
