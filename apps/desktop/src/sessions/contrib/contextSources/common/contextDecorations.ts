import type { ContextItem, Uri } from 'contracts';
import { isInside, parentOf } from '../../../../base/common/path';
import type { FileDecoration, FileDecorations } from '../../../../workbench/services/decorations/common/decorations';
import type { TabDecoration, TabDecorations } from '../../../../workbench/services/tabDecorations/common/tabDecorations';
import { ROLES, type SentContext } from '../../../services/contextSources/common/contextSources';

const appendReason = (existing: string | undefined, reason: string): string => {
  if (!existing) return reason;
  const parts = existing.split(' · ');
  return parts.includes(reason) ? existing : `${existing} · ${reason}`;
};

/**
 * 파일 탐색기용 에이전트 표시를 만든다.
 * - folder 항목: `agent: 'context', agentInherit: true` (펼쳤을 때 하위 디렉토리·파일에도 상속)
 * - document 항목: `agent: 'context'`
 * - 선택된 항목의 미선택 조상 폴더: `agent: 'partial'` (부분 선택 점선 바)
 * - `tone`은 비워 두어 기존 버전 변경 점(`•`) 계산을 건드리지 않는다.
 */
export function buildExplorerContextDecorations(
  sent: SentContext,
  chips: readonly ContextItem[],
): FileDecorations {
  const map = new Map<Uri, FileDecoration>();
  const isOnlyChips = chips.some((item) => item.role === 'material' && item.use === 'only');
  const activeResources = isOnlyChips ? [] : sent.items;

  const markSelected = (uri: Uri, inherit: boolean, reason: string) => {
    const current = map.get(uri) ?? {};
    map.set(uri, {
      ...current,
      agent: 'context',
      agentInherit: current.agentInherit || inherit || undefined,
      agentLabel: appendReason(current.agentLabel, reason),
    });
  };

  const selectedUris: Uri[] = [];
  for (const item of activeResources) {
    const uri = item.target.uri;
    if (uri === null) continue;
    selectedUris.push(uri);
    markSelected(uri, item.kind === 'folder', `에이전트가 볼 리소스 · ${ROLES[item.role].label}`);
  }
  for (const chip of chips) {
    const uri = chip.target.uri;
    if (uri === null) continue;
    selectedUris.push(uri);
    markSelected(uri, chip.kind === 'folder', `이번 메시지에 붙인 항목 · ${ROLES[chip.role].label}`);
  }

  // 조상 폴더가 직접 선택되지 않았고, 더 위 조상에 상속 선택(folder)도 없으면 부분 선택(partial) 표시
  const hasInheritedAncestor = (dirUri: Uri): boolean => {
    let cursor = parentOf(dirUri);
    while (cursor !== '') {
      if (map.get(cursor)?.agentInherit) return true;
      cursor = parentOf(cursor);
    }
    return false;
  };

  for (const uri of selectedUris) {
    let ancestor = parentOf(uri);
    while (ancestor !== '') {
      const existing = map.get(ancestor);
      if (existing?.agent !== 'context' && !hasInheritedAncestor(ancestor)) {
        map.set(ancestor, {
          ...existing,
          agent: 'partial',
          agentLabel: appendReason(existing?.agentLabel, '하위 일부 선택됨'),
        });
      }
      ancestor = parentOf(ancestor);
    }
  }

  return map;
}

/**
 * 에디터 탭 바용 에이전트 표시를 만든다.
 * - 탭 알림 체크박스(`sent.openDocuments` / `sent.activeDocument`)와 1:1로 연동한다.
 * - 리소스 폴더 선택은 탭 바에 섞지 않는다.
 * - 입력창 `@` 조각이 열린 탭을 직접 지목하거나 `이것만 보기(use: 'only')`가 걸린 경우만 반영한다.
 */
export function buildTabContextDecorations(
  sent: SentContext,
  chips: readonly ContextItem[],
  openTabUris: readonly Uri[],
): TabDecorations {
  const map = new Map<string, TabDecoration>();
  const isOnlyChips = chips.some((item) => item.role === 'material' && item.use === 'only');
  const isShown = (uri: Uri) => !isOnlyChips || chips.some(({ target }) => target.uri !== null && isInside(uri, target.uri));
  const notifiedTabs = new Set(sent.openDocuments.filter(isShown));
  const activeDoc = sent.activeDocument !== null && isShown(sent.activeDocument) ? sent.activeDocument : null;

  for (const uri of new Set(openTabUris)) {
    const reasons: string[] = [];
    if (uri === activeDoc) reasons.push('에이전트가 보고 있는 현재 탭');
    else if (notifiedTabs.has(uri)) reasons.push('에이전트에게 알리는 탭');

    if (chips.some(({ target }) => target.uri !== null && isInside(uri, target.uri))) {
      reasons.push('이번 메시지에 붙인 항목');
    }

    if (reasons.length === 0) continue;
    map.set(uri, {
      agent: 'context',
      label: reasons.reduce((acc, reason) => appendReason(acc, reason), undefined as string | undefined),
    });
  }

  return map;
}
