import { ContextItem, OpenPage, Uri, type Scope, type TaskRequest } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../../base/common/ids';
import { isInside } from '../../../../base/common/path';

// 에이전트가 볼 것. 대화 내내 걸어 두는 것은 출처(탭, 리소스, 웹)가 내놓고, 이번 메시지만의 것은 입력칸의 조각이다.
// 무엇을 해도 되는지(권한, 한도)는 볼 것이 아니므로 여기에 두지 않는다

export const ROLES: Readonly<Record<ContextItem['role'], { label: string; detail: string }>> = {
  edit: { label: '고칠 곳', detail: '여기만 고칩니다' },
  verify: { label: '확인할 글', detail: '본문은 두고 각주와 제안만 답니다' },
  reference: { label: '본보기', detail: '모양과 짜임을 따라 합니다' },
  material: { label: '재료', detail: '읽기만 합니다' },
  rule: { label: '지킬 규칙', detail: '일하는 내내 지킵니다' },
};

export type NewContextItem = Pick<ContextItem, 'kind' | 'target'> & Partial<Pick<ContextItem, 'role' | 'preview' | 'use' | 'blocks' | 'find'>>;
export function createContextItem({ kind, target, role = kind === 'folder' || kind === 'source' ? 'material' : 'edit', preview = target.label, use = role === 'material' ? 'first' : null, blocks = null, find = null }: NewContextItem): ContextItem {
  return { id: createId('context'), kind, role, target, preview: preview.replaceAll(/\s+/g, ' ').trim().slice(0, 80), use, stats: null, blocks, find };
}
export const isSameTarget = (a: ContextItem['target'], b: ContextItem['target']): boolean => a.uri === b.uri && a.sourceId === b.sourceId && JSON.stringify(a.anchor) === JSON.stringify(b.anchor);

/** 출처 하나가 내놓는 것. 필요한 것만 채운다 */
export interface ContextContribution {
  /** 볼 것과 그 쓰임 */
  readonly items?: readonly ContextItem[];
  /** 켜면 내놓은 것 밖은 막는다 */
  readonly onlyPicked?: boolean;
  /** 화면에서 함께 보고 있는 문서와 웹 탭. 출처 하나만 내놓는다 */
  readonly screen?: { readonly activeDocument: Uri | null; readonly openDocuments: readonly Uri[]; readonly openPages?: readonly OpenPage[] };
  /** 출처 하나만 내놓는다 */
  readonly web?: Scope['web'];
}

/** 보낼 때의 상단바. 메시지와 함께 남아서 다시 만들거나 줄을 서도 그대로다 */
export const SentContext = z.object({
  items: z.array(ContextItem),
  onlyPicked: z.boolean(),
  activeDocument: Uri.nullable(),
  openDocuments: z.array(Uri),
  openPages: z.array(OpenPage).default([]),
  web: z.enum(['off', 'ask', 'on']),
  /** 처음 값과 다른 출처. 보낸 메시지에 보인다 */
  notes: z.array(z.string()),
});
export type SentContext = z.infer<typeof SentContext>;

export function combineContributions(contributions: readonly ContextContribution[], notes: readonly string[]): SentContext {
  const single = <T>(name: string, values: readonly (T | undefined)[]): T | undefined => {
    const given = values.filter((value) => value !== undefined);
    if (given.length > 1) throw new Error(`${name}을 내놓는 출처가 둘입니다`);
    return given[0];
  };
  const screen = single('화면', contributions.map((each) => each.screen));
  return {
    items: contributions.flatMap(({ items = [] }) => items),
    onlyPicked: contributions.some(({ onlyPicked }) => onlyPicked),
    activeDocument: screen?.activeDocument ?? null,
    openDocuments: [...(screen?.openDocuments ?? [])],
    openPages: [...(screen?.openPages ?? [])],
    // 웹을 맡은 출처가 없으면 보내지 않는다
    web: single('웹', contributions.map((each) => each.web)) ?? 'off',
    notes: [...notes],
  };
}

/** 상단바와 조각을 맡길 일의 볼 것으로 합친다. 이번 메시지의 조각이 앞선다 */
export function toRequestContext(sent: SentContext, chips: readonly ContextItem[]): Pick<TaskRequest, 'context' | 'activeDocument' | 'openDocuments' | 'openPages' | 'scope'> {
  // 조각에 「이것만 보기」가 있으면 상단바에 걸어 둔 것도 보지 않는다
  const only = chips.filter((item) => item.role === 'material' && item.use === 'only');
  const isOnlyChips = only.length > 0;
  const isShown = (uri: Uri) => !isOnlyChips || chips.some(({ target }) => target.uri !== null && isInside(uri, target.uri));
  const context = [...chips, ...(isOnlyChips ? [] : sent.items.filter((item) => !chips.some((chip) => isSameTarget(chip.target, item.target))))];
  const activeDocument = sent.activeDocument !== null && isShown(sent.activeDocument) ? sent.activeDocument : null;
  const openDocuments = sent.openDocuments.filter(isShown);
  const urisOf = (items: readonly ContextItem[]) => items.flatMap(({ target }) => target.uri ?? []);
  const uris = isOnlyChips ? urisOf(only) : sent.onlyPicked ? [...urisOf(sent.items), ...openDocuments, ...(activeDocument === null ? [] : [activeDocument])] : [];
  return {
    context,
    activeDocument,
    openDocuments,
    // 웹을 끄면 무엇을 보는지도 알리지 않는다
    openPages: isOnlyChips || sent.web === 'off' ? [] : sent.openPages,
    scope: { uris: [...new Set(uris)], onlyListed: isOnlyChips || sent.onlyPicked, sourceIds: context.flatMap(({ target }) => target.sourceId ?? []), web: sent.web },
  };
}

/** 출처마다 고른 값. 모양은 출처가 안다 */
export type ContextValues = Readonly<Record<string, unknown>>;
