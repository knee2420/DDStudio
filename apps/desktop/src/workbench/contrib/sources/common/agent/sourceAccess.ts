import type { SourceId, Target } from 'contracts';
import type { ToolCall } from '../../../../../platform/agentTasks/common/agentTool';
import type { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { ISourceHostService, type SourceRecord } from '../sourceHost';

const allowed = (call: ToolCall, { info, taskId }: SourceRecord) => call.scope.canUseSource(info, taskId === call.taskId);

/** 볼 수 있는 자료인지 확인하고 준다 */
export async function requireSource(accessor: ServicesAccessor, call: ToolCall, target: Pick<Target, 'uri' | 'sourceId'>): Promise<SourceRecord> {
  if (target.sourceId === null && target.uri !== null) call.scope.requireRead(target.uri);
  const sources = accessor.get(ISourceHostService);
  const record = await sources.resolve(target);
  if (!allowed(call, record)) throw new AppError('denied', `맡긴 범위에 없는 자료입니다: ${record.info.title}`);
  return record;
}
export async function requireSources(accessor: ServicesAccessor, call: ToolCall, sourceIds: readonly SourceId[]): Promise<SourceRecord[]> {
  const records: SourceRecord[] = [];
  for (const sourceId of sourceIds) records.push(await requireSource(accessor, call, { sourceId, uri: null }));
  return records;
}
/** 번호를 주지 않으면 붙인 재료 모두. 재료도 없으면 볼 수 있는 곳 모두 */
export async function materialSources(accessor: ServicesAccessor, call: ToolCall): Promise<Awaited<ReturnType<ISourceHostService['collect']>>> {
  const { materials, folders } = call.scope;
  const targets = materials.length > 0 ? materials : folders.length > 0 ? folders.map((uri) => ({ uri, sourceId: null, label: uri })) : [{ uri: '', sourceId: null, label: '작업 폴더' }];
  const found = await accessor.get(ISourceHostService).collect(targets);
  return { ...found, sources: found.sources.filter((record) => allowed(call, record)) };
}
