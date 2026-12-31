import { ContextItem, OpenPage, Uri, type Scope, type TaskRequest } from 'contracts';
import { z } from 'zod';
import { createId } from '../../../../base/common/ids';
import { isInside } from '../../../../base/common/path';

// 에이전트가 볼 것. 대화 내내 걸어 두는 것은 출처(탭, 리소스, 웹)가 내놓고, 이번 메시지만의 것은 입력칸의 조각이다.
// 무엇을 해도 되는지(권한, 한도)는 볼 것이 아니므로 여기에 두지 않는다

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

/**
 * 보내 둔 웹 탭을 지금 열린 탭에 다시 잇는다. 탭을 새로 열면 번호가 바뀌어, 옛 번호로는 읽을 수 없다.
 * 같은 탭이 없으면 같은 주소의 탭으로 잇고, 그것도 없으면 닫힌 것으로 뺀다
 */
export function relinkPages(pages: readonly OpenPage[], open: readonly OpenPage[]): { pages: OpenPage[]; closed: OpenPage[] } {
  const left = new Map(open.map((page) => [page.tabId, page]));
  const take = (page: OpenPage | undefined): OpenPage | null => {
    if (page) left.delete(page.tabId);
    return page ?? null;
  };
  // 번호가 그대로인 것부터 짝지어야, 주소가 같은 다른 탭에 빼앗기지 않는다
  const same = pages.map(({ tabId }) => take(left.get(tabId)));
  const linked = pages.map((page, index) => {
    if (same[index]) return same[index];
    const alike = [...left.values()].filter(({ address }) => address === page.address);
    return take(alike.find(({ title }) => title === page.title) ?? alike.find(({ shown }) => shown) ?? alike[0]);
  });
  return { pages: linked.filter((page) => page !== null), closed: pages.filter((_, index) => linked[index] === null) };
}

/** 고른 범위가 같은지. 탭의 번호와 제목, 지금 보는 문서는 고른 것이 아니라 따지지 않는다 */
export function isSameScope(a: SentContext, b: SentContext): boolean {
  const scopeOf = ({ items, onlyPicked, openDocuments, openPages, web }: SentContext) =>
    JSON.stringify([items.map(({ role, use, target: { uri, sourceId, anchor } }) => JSON.stringify([role, use, uri, sourceId, anchor])).sort(), onlyPicked, [...openDocuments].sort(), openPages.map(({ address }) => address).sort(), web]);
  return scopeOf(a) === scopeOf(b);
}

/** 출처마다 고른 값. 모양은 출처가 안다 */
export type ContextValues = Readonly<Record<string, unknown>>;
