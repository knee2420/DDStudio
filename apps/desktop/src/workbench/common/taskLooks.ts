import type { ComponentType } from 'react';
import type { TaskItem } from '../../platform/backgroundTasks/common/backgroundTasks';

/** 뒤에서 도는 일의 종류마다 다른 모습. 목록과 탭을 그리는 쪽은 종류를 모르고 이것만 쓴다 */
export interface TaskLook {
  /** 어느 종류의 것인지 */
  kind: string;
  /** 사람에게 묻는 모습. 없으면 물음의 글만 보인다. 답은 사람만 한다 */
  Question?: ComponentType<{ jobId: string; item: TaskItem; onAnswer: (value: unknown) => void }>;
  /** 끝난 항목을 열 때 부른다. 없으면 열 것이 없다 */
  open?: { label: string; useOpen: () => (item: TaskItem) => void };
}
const looks = new Map<string, TaskLook>();
export function registerTaskLook(look: TaskLook): void {
  if (looks.has(look.kind)) throw new Error(`이미 있는 모습입니다: ${look.kind}`);
  looks.set(look.kind, look);
}
export const getTaskLook = (kind: string): TaskLook | undefined => looks.get(kind);

interface TaskListPart {
  id: string;
  order: number;
  component: ComponentType;
}
const parts: TaskListPart[] = [];
/** 작업 목록의 맨 아래에 기능이 더하는 것. 늘 허락한 사이트 같은 것 */
export const registerTaskListPart = (part: TaskListPart): void => void parts.push(part);
export const getTaskListParts = (): readonly TaskListPart[] => parts.toSorted((a, b) => a.order - b.order);
