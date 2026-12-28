import { Snapshot, SnapshotInput, TaskId, type SnapshotId, type Uri } from 'contracts';
import { z } from 'zod';
import { createServiceIdentifier } from '../../instantiation/common/instantiation';
import { defineRequest } from '../../ipc/common/ipc';

/** 맡길 때 열린 문서의 지금 모습. 저장하지 않은 글까지 담는다 */
export const SaveSnapshots = defineRequest('workbench.snapshot.save', { taskId: TaskId, documents: z.array(SnapshotInput) }, { snapshots: z.array(Snapshot) });
export const DiscardSnapshots = defineRequest('workbench.snapshot.discard', { taskId: TaskId });

export interface SnapshotText {
  snapshot: Snapshot;
  content: string;
  /** 화면에 보이던 너비. 닫힌 문서면 null */
  width: number | null;
}

export const ISnapshotHostService = createServiceIdentifier<ISnapshotHostService>('snapshotHostService');
/** 에이전트가 보는 문서는 늘 사본이다. 사람이 쓰는 중에도 흔들리지 않는다 */
export interface ISnapshotHostService {
  save(taskId: TaskId, documents: readonly SnapshotInput[]): Promise<Snapshot[]>;
  /** 이 일의 가장 새 사본. 없으면 null */
  latest(taskId: TaskId, uri: Uri): Promise<SnapshotText | null>;
  /** 맡길 때의 글. 그 뒤에 고친 것과 견줄 때 쓴다 */
  first(taskId: TaskId, uri: Uri): Promise<SnapshotText>;
  get(snapshotId: SnapshotId): Promise<SnapshotText>;
  /** 사본이 없으면 지금 글로 만든다. 화면에 열려 있으면 쓰던 글로 */
  read(taskId: TaskId, uri: Uri): Promise<SnapshotText>;
  list(taskId: TaskId): Promise<Snapshot[]>;
  discard(taskId: TaskId): Promise<void>;
  /** 화면에 열려 있는 문서의 쓰던 글을 받아 오는 쪽. 문서 기능이 넣는다 */
  setLiveReader(reader: (uri: Uri) => Promise<SnapshotInput | null>): void;
}
