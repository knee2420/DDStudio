import { Evaluation, type TaskId } from 'contracts';
import { registerSingleton } from '../../../../platform/instantiation/common/extensions';
import { IDatabase } from '../../../../platform/storage/common/storage';
import { RecordStore } from '../../../../platform/storage/node/recordStore';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { IEvaluationHostService } from '../common/evaluation';

class EvaluationStore implements IEvaluationHostService {
  private readonly records;
  constructor(database: IDatabase, workspaces: IWorkspaceHostService) {
    this.records = new RecordStore(database.records.evaluations, Evaluation, workspaces, ({ evaluationId, taskId }) => ({ id: evaluationId, keys: { task_id: taskId } }));
  }
  async ofTask(taskId: TaskId): Promise<Evaluation | null> {
    return (await this.records.list({ keys: { task_id: taskId } })).at(-1) ?? null;
  }
  save(evaluation: Evaluation): Promise<void> {
    return this.records.put(evaluation);
  }
}
registerSingleton(IEvaluationHostService, EvaluationStore, [IDatabase, IWorkspaceHostService]);
