import type { ChatMessage, MessagePart, SavedConversation, ToolRecord } from 'agent-ui';
import type { Activity, ConversationMessage, TaskId } from 'contracts';
import { z } from 'zod';
import type { HistoryMessage } from '../../../../platform/agentHost/common/agentHost';
import { SentExtra } from './chatService';

const Meta = z.object({
  type: z.literal('meta'),
  parentId: z.string().nullable(),
  end: z.enum(['done', 'cancelled', 'failed']).nullable().default(null),
  error: z.string().nullable().default(null),
  quote: z.object({ messageId: z.string(), text: z.string() }).nullable().default(null),
  extra: SentExtra.nullable().default(null),
});
const Part = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('reasoning'), text: z.string() }),
  z.object({ type: z.literal('tool'), callId: z.string() }),
  z.object({ type: z.literal('addition'), id: z.string(), text: z.string() }),
]) satisfies z.ZodType<MessagePart>;

/** 첫 칸에 갈래와 끝, 나머지에 글과 줄의 번호. 붙인 파일의 내용은 자료가 따로 보관한다 */
export function encodeMessage(message: ChatMessage, taskId: TaskId | null, at: number): ConversationMessage {
  const meta: z.input<typeof Meta> = { type: 'meta', parentId: message.parentId, end: message.end ?? null, error: message.error ?? null, quote: message.quote ?? null, extra: SentExtra.safeParse(message.extra).data ?? null };
  return { id: message.id, role: message.role, taskId, parts: [meta, ...message.parts.map((part) => ({ ...part }))], at };
}
export function decodeMessage({ id, role, parts }: ConversationMessage): ChatMessage | null {
  const meta = Meta.safeParse(parts[0]).data;
  if (!meta) return null;
  return {
    id,
    role,
    parentId: meta.parentId,
    parts: parts.slice(1).flatMap((part) => Part.safeParse(part).data ?? []),
    ...(meta.end !== null && { end: meta.end }),
    ...(meta.error !== null && { error: meta.error }),
    ...(meta.quote !== null && { quote: meta.quote }),
    ...(meta.extra !== null && { extra: meta.extra }),
  };
}

const ENDED: ReadonlySet<Activity['status']> = new Set(['done', 'partial', 'skipped', 'blocked', 'cancelled']);
export const isEnded = ({ status }: Pick<Activity, 'status'>): boolean => ENDED.has(status);
/** 대화에 줄로 보일 것. 보조가 한 일은 맡긴 줄 아래에 모은다 */
export const isTopLevel = ({ agentId, parentCallId }: Pick<Activity, 'agentId' | 'parentCallId'>): boolean => agentId === 'main' && parentCallId === null;
export const toToolRecord = (activity: Activity): ToolRecord => ({
  callId: activity.callId,
  name: activity.command,
  input: null,
  status: !isEnded(activity) ? 'running' : activity.status === 'blocked' || activity.status === 'cancelled' ? 'failed' : 'done',
});

export interface Restored {
  saved: SavedConversation;
  tasks: Map<string, TaskId>;
  /** 답을 받지 못한 채 앱이 꺼진 말의 답변. 새로 만든 것이라 보관해야 한다 */
  cut: { message: ChatMessage; taskId: TaskId } | null;
}
/** 보관한 말과 한 일의 기록으로 대화를 되살린다 */
export function restoreConversation(messages: readonly ConversationMessage[], activities: readonly Activity[]): Restored {
  const tasks = new Map<string, TaskId>();
  const tree: ChatMessage[] = [];
  for (const message of messages) {
    const decoded = decodeMessage(message);
    // 앞의 말을 읽을 수 없으면 갈래가 끊긴다. 맨 앞부터 다시 잇는다
    if (!decoded) continue;
    tree.push(decoded.parentId === null || tree.some(({ id }) => id === decoded.parentId) ? decoded : { ...decoded, parentId: tree.at(-1)?.id ?? null });
    if (message.taskId !== null) tasks.set(message.id, message.taskId);
  }
  const last = tree.at(-1);
  const lastTask = last && tasks.get(last.id);
  let cut: Restored['cut'] = null;
  if (last?.role === 'user' && lastTask) {
    const known = new Set(tree.flatMap((message) => message.parts.flatMap((part) => (part.type === 'tool' ? [part.callId] : []))));
    const rows = activities.filter((activity) => activity.taskId === lastTask && isTopLevel(activity) && !known.has(activity.callId));
    const number = Number(/-(\d+)$/.exec(last.id)?.[1] ?? tree.length);
    cut = { taskId: lastTask, message: { id: `assistant-${number + 1}`, parentId: last.id, role: 'assistant', end: 'failed', error: '하던 중에 앱이 꺼졌습니다', parts: rows.map(({ callId }) => ({ type: 'tool', callId })) } };
    tree.push(cut.message);
    tasks.set(cut.message.id, lastTask);
  }
  const shown = new Set(tree.flatMap((message) => message.parts.flatMap((part) => (part.type === 'tool' ? [part.callId] : []))));
  return {
    saved: { tree, headId: tree.at(-1)?.id ?? null, tools: activities.filter((activity) => shown.has(activity.callId)).map((activity) => ({ ...toToolRecord(activity), ...(!isEnded(activity) && { status: 'failed' as const }) })) },
    tasks,
    cut,
  };
}
export interface HistoryImage {
  imageId: string;
  label: string;
  note: string | null;
}

function collectHistoryImages(message: ChatMessage, imagesOf: (callId: string) => readonly HistoryImage[]): HistoryImage[] {
  const seen = new Set<string>();
  const collected: HistoryImage[] = [];
  for (const part of message.parts) {
    if (part.type !== 'tool') continue;
    for (const image of imagesOf(part.callId)) {
      if (seen.has(image.imageId)) continue;
      seen.add(image.imageId);
      collected.push(image);
    }
  }
  return collected;
}

/** 답도 한 일도 없이 사람이 멈춘 것 */
const isUntouched = ({ role, end, parts }: ChatMessage, isByModel: (callId: string) => boolean): boolean => role === 'assistant' && end === 'cancelled' && !parts.some((part) => (part.type === 'tool' && isByModel(part.callId)) || ('text' in part && part.type !== 'reasoning' && part.text.trim() !== ''));
/** 에이전트에게 줄 앞의 대화. 시작도 하기 전에 멈춘 부탁은 거둔 것이라 뺀다. 이어 하기로 되살린 것은 남긴다 */
export function historyOf(
  messages: readonly ChatMessage[],
  isByModel: (callId: string) => boolean,
  imagesOf?: (callId: string) => readonly HistoryImage[],
): HistoryMessage[] {
  const withdrawn = new Set(messages.flatMap((message, index) => (isUntouched(message, isByModel) && !SentExtra.safeParse(messages[index + 1]?.extra).data?.resume ? [message.id, message.parentId] : [])));
  return messages
    .filter(({ id }) => !withdrawn.has(id))
    .map((message) => {
      const quoted = message.quote ? `> ${message.quote.text.replaceAll('\n', '\n> ')}\n\n${textOfMessage(message)}` : textOfMessage(message);
      const images = imagesOf ? collectHistoryImages(message, imagesOf) : [];
      if (images.length === 0) return { role: message.role, text: quoted };
      const summary = `[이 차례에 남겨 둔 화면 그림: ${images.map(({ imageId, label, note }) => `${imageId} (${[label, note].filter(Boolean).join(' · ')})`).join(', ')}]`;
      return { role: message.role, text: quoted ? `${quoted}\n\n${summary}` : summary };
    });
}
/** 에이전트에게 줄 앞의 말. 한 일은 빼고 글만 */
export const textOfMessage = ({ parts }: ChatMessage): string => parts.flatMap((part) => (part.type === 'text' || part.type === 'addition' ? [part.text] : [])).join('\n\n');
