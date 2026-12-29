import type { Activity, TaskId } from 'contracts';
import type { ComponentType } from 'react';

/** 대화 화면에 기능이 끼워 넣는 것. 대화 화면은 누가 무엇을 넣었는지 모른다 */

/** 입력칸 바로 위에 늘 보이는 것. 물음, 할 일, 진행 */
export interface ChatTray {
  id: string;
  order: number;
  component: ComponentType<{ taskId: TaskId; running: boolean }>;
}
const trays: ChatTray[] = [];
export const registerChatTray = (tray: ChatTray): void => void trays.push(tray);
export const getChatTrays = (): readonly ChatTray[] => trays.toSorted((a, b) => a.order - b.order);

/** 끝난 답 아래에 */
export interface ReplyFooter {
  id: string;
  order: number;
  component: ComponentType<{ messageId: string; isDone: boolean }>;
}
const footers: ReplyFooter[] = [];
export const registerReplyFooter = (footer: ReplyFooter): void => void footers.push(footer);
export const getReplyFooters = (): readonly ReplyFooter[] => footers.toSorted((a, b) => a.order - b.order);

/** command 하나의 줄을 다르게 그린다. 없으면 한 줄로 보인다 */
export type ToolViewProps = { activity: Activity };
const toolViews = new Map<string, ComponentType<ToolViewProps>>();
export const registerToolView = (command: string, component: ComponentType<ToolViewProps>): void => void toolViews.set(command, component);
export const getToolView = (command: string): ComponentType<ToolViewProps> | undefined => toolViews.get(command);
