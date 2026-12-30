import type { ConversationSummary } from 'agent-ui';
import { Target, type ContextItem, type ConversationId, type Uri } from 'contracts';
import { z } from 'zod';
import { ASKED_WORKS, type AskedWorkKind } from '../../../../platform/quickAsk/common/quickAsk';

/** 문서에서 바로 시킨 일의 세션이 대화에 덧붙여 남기는 것 */
export const InlineMeta = z.object({
  /** 시킨 자리. 글이 바뀌면 따라간다 */
  place: Target.nullable(),
  work: z.enum(Object.keys(ASKED_WORKS) as [AskedWorkKind, ...AskedWorkKind[]]),
  /** 같은 이름으로 또 시키면 이 세션에 이어진다 */
  key: z.string().nullable(),
  /** 마지막에 시킨 것. 돌고 있지 않은데 running이면 하던 중에 끊긴 것이다 */
  state: z.enum(['running', 'done', 'failed', 'stopped']),
});
export type InlineMeta = z.infer<typeof InlineMeta>;

export const isInline = ({ kind }: Pick<ConversationSummary, 'kind'>): boolean => kind === 'inline';
export const inlineMetaOf = (item: Pick<ConversationSummary, 'kind' | 'metadata'>): InlineMeta | null => (isInline(item) ? (InlineMeta.safeParse(item.metadata).data ?? null) : null);

/** 댓글과 메모는 문서 위에 제 표시가 따로 있다 */
const MARKED: ReadonlySet<AskedWorkKind> = new Set(['ask.edit', 'ask.continue']);
export type InlineStatus = 'running' | 'awaiting_approval' | 'needs_review' | 'done' | 'error' | 'interrupted';
export interface InlineSession {
  id: ConversationId;
  title: string;
  uri: Uri | null;
  meta: InlineMeta;
  status: InlineStatus;
  /** 승인을 기다리는 곳의 수 */
  waiting: number;
  unread: boolean;
  isMarked: boolean;
  /** 시킨 글이 문서에서 없어졌다 */
  isLost: boolean;
  updatedAt: number;
}
export function toInlineSession(item: ConversationSummary, { isAsking, waiting, isLost }: { isAsking: boolean; waiting: number; isLost: boolean }): InlineSession | null {
  const meta = inlineMetaOf(item);
  if (!meta) return null;
  const status = ((): InlineStatus => {
    if (item.phase === 'awaiting-approval' || isAsking) return 'awaiting_approval';
    if (item.phase !== 'idle') return 'running';
    if (waiting > 0) return 'needs_review';
    return meta.state === 'done' ? 'done' : meta.state === 'failed' ? 'error' : 'interrupted';
  })();
  return { id: item.id, title: item.title, uri: item.targetUri || null, meta, status, waiting, unread: item.unread, isMarked: MARKED.has(meta.work), isLost, updatedAt: item.updatedAt };
}

/** 이어서 시킬 때 에이전트에게 함께 주는 자리 */
export function contextOfPlace(id: string, place: Target): ContextItem {
  const isText = place.uri !== null;
  const exact = place.anchor?.kind === 'quote' ? place.anchor.exact : '';
  return {
    id: `place/${id}`,
    kind: place.anchor ? 'selection' : isText ? 'document' : 'source',
    role: isText ? 'edit' : 'material',
    target: place,
    preview: exact || place.label,
    use: null,
    stats: null,
    blocks: null,
    find: null,
  };
}
