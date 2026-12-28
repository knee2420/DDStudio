import { join } from 'node:path';
import { deleteIndexStore, openIndexStore, type IndexStore } from 'local-store/node';
import { IEnvironmentService } from '../../environment/common/environment';
import { registerSingleton } from '../../instantiation/common/extensions';
import { IIndexStorageService } from '../common/indexStorage';

export class IndexStorageService implements IIndexStorageService {
  constructor(private readonly environment: Pick<IEnvironmentService, 'indexesPath'>) {}

  open(workspaceId: string): IndexStore {
    return openIndexStore(this.pathOf(workspaceId));
  }
  delete(workspaceId: string): void {
    deleteIndexStore(this.pathOf(workspaceId));
  }
  private pathOf(workspaceId: string): string {
    return join(this.environment.indexesPath, `${workspaceId}.db`);
  }
}
registerSingleton(IIndexStorageService, IndexStorageService, [IEnvironmentService]);
