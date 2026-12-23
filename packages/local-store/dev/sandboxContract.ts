// 화면(브라우저)과 sandboxApi(Node)가 함께 쓰는 타입. Node 모듈을 가져오지 않는다.
import type { Task, TaskRun } from '../src/index';

export interface QueueState {
  now: number;
  tasks: (Task & { runs: TaskRun[] })[];
}

export const LAB_SCENARIOS = ['success', 'throws', 'breaks-foreign-key'] as const;
export type LabScenario = (typeof LAB_SCENARIOS)[number];

export interface LabState {
  appliedMigrations: string[];
  sessionColumns: string[];
  sessions: Record<string, unknown>[];
  messageCount: number;
}

export interface LabReport {
  scenario: LabScenario;
  before: LabState;
  after: LabState;
  backupFile: string | null;
  error: { code: string; message: string } | null;
}
