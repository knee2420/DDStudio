import './searchView.css';
import { Badge } from 'design-kit/core/display/badge';
import { Input } from 'design-kit/core/inputs/input';
import { Toggle } from 'design-kit/core/inputs/toggle';
import { CaseSensitive, FileText } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createQueryStore } from '../core/queryStore';
import type { SearchGroup, SearchMatch, SearchProvider, SearchQuery, SearchResult, TreeProvider } from '../core/types';
import { Highlight } from './Highlight';
import { messagesFor, type Language } from './messages';
import { TreeView } from './TreeView';

export interface SearchViewProps {
  provider: SearchProvider;
  /** 찾은 줄을 눌렀을 때 */
  onOpen?: (group: SearchGroup, match: SearchMatch) => void;
  /** 찾은 줄을 끌 때 담을 것 */
  onDragOut?: (group: SearchGroup, match: SearchMatch | undefined, data: DataTransfer) => void;
  /** 밖에서 찾아 달라고 한 말. 부탁마다 새 객체를 준다 */
  request?: { text: string } | null;
  /** 입력칸 아래의 짧은 도움말 */
  hint?: string;
  language?: Language;
  /** 입력을 멈추고 이만큼 지나면 찾는다 */
  delayMs?: number;
}

/** 찾은 결과를 트리로 보여 준다. 키보드 이동과 많은 줄 처리를 TreeView에 맡긴다 */
function toTree(result: SearchResult): { provider: TreeProvider; expanded: string[]; find: (id: string) => { group: SearchGroup; match?: SearchMatch } | undefined } {
  const rows = new Map<string, { group: SearchGroup; match?: SearchMatch }>();
  const groupIds: string[] = [];
  for (const [g, group] of result.groups.entries()) {
    rows.set(`${g}`, { group });
    groupIds.push(`${g}`);
    for (const [m, match] of group.matches.entries()) rows.set(`${g}/${m}`, { group, match });
  }
  return {
    expanded: groupIds,
    find: (id) => rows.get(id),
    provider: {
      getChildren: (parentId) =>
        parentId === null
          ? groupIds.map((id) => ({ id, label: rows.get(id)!.group.label, detail: rows.get(id)!.group.detail, isFolder: true }))
          : rows.get(parentId)!.group.matches.map((match, m) => ({ id: `${parentId}/${m}`, label: `${match.line}: ${match.text.trim()}`, isFolder: false })),
    },
  };
}

export function SearchView({ provider, onOpen, onDragOut, request, hint, language = 'ko', delayMs = 200 }: SearchViewProps) {
  const text = messagesFor(language);
  const [input, setInput] = useState(request?.text ?? '');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const store = useMemo(() => createQueryStore<SearchQuery, SearchResult>((query, signal) => provider.search(query, signal), { delayMs }), [provider, delayMs]);
  const state = useSyncExternalStore(store.subscribe, store.getState);

  useEffect(() => {
    if (input.trim()) store.ask({ text: input.trim(), caseSensitive });
    else store.clear();
  }, [store, input, caseSensitive]);
  useEffect(() => () => store.clear(), [store]);
  useEffect(() => void (request && setInput(request.text)), [request]);

  const tree = useMemo(() => (state.result ? toTree(state.result) : null), [state.result]);
  const lines = state.result?.groups.reduce((sum, group) => sum + group.matches.length, 0) ?? 0;
  const summary = text.searchSummary.replace('{groups}', String(state.result?.groups.length)).replace('{matches}', String(lines));

  return (
    <section className="dd-nav-search" aria-label={text.search} data-dd-kit>
      <div className="dd-nav-search-bar">
        <Input size="sm" aria-label={text.search} placeholder={text.searchPlaceholder} value={input} onValueChange={setInput} />
        <Toggle aria-label={text.caseSensitive} title={text.caseSensitive} pressed={caseSensitive} onPressedChange={setCaseSensitive}>
          <CaseSensitive size={16} />
        </Toggle>
      </div>
      {state.status === 'error' ? (
        <p className="dd-nav-problem" role="alert">
          {text.searchFailed}: {state.error}
        </p>
      ) : (
        <p className="dd-nav-search-status" role="status">
          {state.status === 'idle' && hint}
          {state.status === 'loading' && text.loading}
          {state.status === 'ready' && (lines === 0 ? text.searchEmpty : summary)}
          {state.status === 'ready' && state.result?.truncated && ` · ${text.searchTruncated}`}
        </p>
      )}
      {tree && lines > 0 && (
        <div className="dd-nav-search-results" aria-busy={state.status === 'loading'}>
          <TreeView
            provider={tree.provider}
            language={language}
            label={text.search}
            initialExpanded={tree.expanded}
            onOpen={(item) => {
              const row = tree.find(item.id);
              if (row?.match) onOpen?.(row.group, row.match);
            }}
            onDragOut={onDragOut && ((item, data) => {
              const row = tree.find(item.id);
              if (row) onDragOut(row.group, row.match, data);
            })}
            renderIcon={(item) => (item.isFolder ? <FileText size={14} /> : <span className="dd-nav-line">{tree.find(item.id)?.match?.line}</span>)}
            renderLabel={(item) => {
              const match = tree.find(item.id)?.match;
              return match ? <Highlight text={match.text} ranges={match.ranges} /> : item.label;
            }}
            renderBadge={(item) => item.isFolder && <Badge variant="outline">{tree.find(item.id)?.group.matches.length}</Badge>}
          />
        </div>
      )}
    </section>
  );
}
