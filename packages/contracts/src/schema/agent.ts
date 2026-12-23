import { z } from 'zod';
import { Anchor } from './anchor';
import { ErrorShape } from './errors';
import { Annotation, Marker } from './marks';

export const Permission = z.enum(['read_only', 'ask', 'allow_edits']);
export type Permission = z.infer<typeof Permission>;

export const TaskRequest = z.object({
  taskId: z.string().min(1),
  prompt: z.string().min(1),
  /** 에이전트가 볼 수 있는 폴더나 파일 */
  scope: z.array(z.string()).default([]),
  /** 사용자가 가리킨 자리 */
  target: Anchor.optional(),
  permission: Permission.default('ask'),
});
export type TaskRequest = z.infer<typeof TaskRequest>;

export const CommandInfo = z.object({
  id: z.string().regex(/^[a-z][\w-]*(\.[a-z][\w-]*)+$/i, '"묶음.동작" 모양이어야 합니다'),
  title: z.string().min(1),
  description: z.string(),
  /** JSON Schema */
  inputSchema: z.record(z.string(), z.json()),
  /** 쓸 수 있는 조건. 없으면 항상 */
  when: z.string().optional(),
});
export type CommandInfo = z.infer<typeof CommandInfo>;

export const TextEdit = z.object({ start: z.int().nonnegative(), end: z.int().nonnegative(), text: z.string() });
export type TextEdit = z.infer<typeof TextEdit>;

/** 고치기 전 파일의 해시. 그사이 파일이 바뀌었으면 conflict로 거절한다. */
const baseHash = z.string().min(1);

const progressBase = { taskId: z.string().min(1), seq: z.int().nonnegative() };
export const Progress = z.discriminatedUnion('kind', [
  z.object({ ...progressBase, kind: z.literal('markdownContent'), text: z.string() }),
  z.object({ ...progressBase, kind: z.literal('reference'), anchor: Anchor, title: z.string().optional() }),
  z.object({ ...progressBase, kind: z.literal('marker'), marker: Marker }),
  z.object({ ...progressBase, kind: z.literal('annotation'), annotation: Annotation }),
  z.object({ ...progressBase, kind: z.literal('textEdit'), uri: z.string().min(1), baseHash, edits: z.array(TextEdit).min(1) }),
  z.object({
    ...progressBase,
    kind: z.literal('workspaceEdit'),
    operations: z
      .array(
        z.discriminatedUnion('op', [
          z.object({ op: z.literal('create'), uri: z.string().min(1), content: z.string() }),
          z.object({ op: z.literal('move'), from: z.string().min(1), to: z.string().min(1) }),
          z.object({ op: z.literal('delete'), uri: z.string().min(1), baseHash }),
        ]),
      )
      .min(1),
  }),
  z.object({ ...progressBase, kind: z.literal('command'), commandId: z.string().min(1), input: z.json() }),
  z.object({ ...progressBase, kind: z.literal('progressMessage'), message: z.string() }),
  z.object({ ...progressBase, kind: z.literal('warning'), message: z.string() }),
  z.object({ ...progressBase, kind: z.literal('undoStop'), id: z.string().min(1) }),
  z.object({ ...progressBase, kind: z.literal('done') }),
  z.object({ ...progressBase, kind: z.literal('failed'), error: ErrorShape }),
]);
export type Progress = z.infer<typeof Progress>;

export const ApprovalRequest = z.object({
  approvalId: z.string().min(1),
  taskId: z.string().min(1),
  toolName: z.string().min(1),
  summary: z.string().min(1),
  input: z.json(),
});
export type ApprovalRequest = z.infer<typeof ApprovalRequest>;

export const ApprovalDecision = z.enum(['allow_once', 'allow_always', 'reject']);
export type ApprovalDecision = z.infer<typeof ApprovalDecision>;
