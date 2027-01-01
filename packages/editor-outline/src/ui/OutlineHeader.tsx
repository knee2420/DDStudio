import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { ChevronRight, Home, LayoutGrid, List } from 'lucide-react';
import { Fragment, useState, type KeyboardEvent, type ReactNode } from 'react';
import { getPath, type OutlineNode, type ViewMode } from '../core';
import { useEditorState, useOutline, useOutlineDocument } from './context';
import { handleHistoryKey } from './rowKeys';

/** 지금 보고 있는 범위와 보기 방식. 들어간 불릿이 사라졌으면 맨 위로 본다. */
export function useLocation(): { path: OutlineNode[]; zoomed: OutlineNode | undefined; view: ViewMode } {
  const { rootNodes, defaultView } = useOutlineDocument();
  const zoomedId = useEditorState((s) => s.activeRootId);
  const path = zoomedId ? getPath(rootNodes, zoomedId) : [];
  const zoomed = path.at(-1);
  return { path, zoomed, view: zoomed?.viewMode ?? defaultView ?? 'bullets' };
}

interface OutlineHeaderProps {
  title: string;
  onTitleChange: (title: string) => void;
  actions?: ReactNode;
}

export function OutlineHeader({ title, onTitleChange, actions }: OutlineHeaderProps) {
  const { store, t } = useOutline();
  const { path, zoomed, view } = useLocation();
  const setView = (next: ViewMode) => {
    // 들어가 있으면 그 불릿의 보기 방식만, 아니면 문서의 기본 보기 방식을 바꾼다
    if (zoomed) store.getState().setNodesViewMode([zoomed.id], next);
    else store.getState().setDefaultView(next);
  };

  return (
    <header className="dd-outline-header">
      {zoomed && (
        <nav aria-label={t('path')}>
          <Pressable onClick={() => store.getState().setZoom(null)}><Home size={13} /> {t('home')}</Pressable>
          {path.map((node) => (
            <Fragment key={node.id}>
              <ChevronRight size={12} aria-hidden />
              <Pressable aria-current={node === zoomed || undefined} onClick={() => store.getState().setZoom(node.id)}>{node.text || t('untitled')}</Pressable>
            </Fragment>
          ))}
        </nav>
      )}
      <div className="dd-outline-heading">
        {zoomed ? (
          <Input variant="plain" value={zoomed.text} placeholder={t('untitled')} aria-label={t('title')} onKeyDown={(event) => void (!handleHistoryKey(event, store) && blurOnEnter(event))} onChange={(event) => store.getState().updateText(zoomed.id, event.target.value)} />
        ) : (
          <DocumentTitle key={title} title={title} onChange={onTitleChange} />
        )}
        <ToggleGroup value={[view]} onValueChange={([next]) => next && setView(next as ViewMode)} aria-label={t('view')}>
          <Toggle value="bullets"><List size={14} /> {t('viewBullets')}</Toggle>
          <Toggle value="board"><LayoutGrid size={14} /> {t('viewBoard')}</Toggle>
        </ToggleGroup>
        {actions}
      </div>
    </header>
  );
}

const blurOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
};

/** 제목이 곧 파일 이름일 수 있어, 다 쓰고 나갈 때 한 번만 알린다. 비우면 되돌린다. */
function DocumentTitle({ title, onChange }: { title: string; onChange: (title: string) => void }) {
  const { t } = useOutline();
  const [draft, setDraft] = useState(title);
  return (
    <Input variant="plain"
      value={draft}
      placeholder={t('untitled')}
      aria-label={t('title')}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDraft(title);
        else blurOnEnter(event);
      }}
      onBlur={() => {
        const next = draft.trim();
        if (!next) setDraft(title);
        else if (next !== title) onChange(next);
      }}
    />
  );
}
