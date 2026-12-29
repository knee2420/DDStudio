import { Button } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Menu } from 'design-kit/core/overlays/menu';
import { addHeading, moveHeading, readHeadings, removeHeading, renameHeading, shiftHeading, type Heading, type HeadingEdit, type HeadingMove } from 'scaffold-sync';
import { useEffect, useMemo, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { markInline } from '../../../../editor/browser/documentDrops';
import { useModelText } from '../../../../editor/browser/useModelText';
import { nodeAt } from '../../../../editor/common/anchors';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import type { DocumentSideProps } from '../../../common/documentSides';
import { Icon } from '../../../browser/icons';
import { PlanNotice } from '../../../browser/planNotice';
import { SendToOutline } from '../common/scaffold';
import { sectionZoom } from './sectionZoom';

const DRAG_TYPE = 'application/x-dd-heading';
/** 본문에 놓으면 그 절로 가는 링크가 된다. `{ uri, title }` */
export const HEADING_DRAG_TYPE = 'application/x-dd-heading-link';

export function ScaffoldView(props: DocumentSideProps) {
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  if (!entitlements.has('scaffold')) return <div data-side="scaffold"><PlanNotice feature="scaffold" detail="제목을 끌어 절을 통째로 옮기고, 아웃라인과 문서의 제목을 함께 맞춥니다." /></div>;
  return <Scaffold {...props} />;
}

/** 커서가 든 제목. 커서 앞의 글에 제목이 몇 개 나왔는지로 안다 */
function useCurrent(view: DocumentSideProps['view'], headings: readonly Heading[]): string | null {
  const [heading, setHeading] = useState<string | null>(null);
  useEffect(() => {
    const writing = view?.writing.get();
    if (!writing) return;
    const read = () => setHeading(writing.place()?.heading ?? null);
    const subscription = writing.onDidMove(read);
    return () => subscription.dispose();
  }, [view]);
  return headings.find(({ title }) => title === heading)?.id ?? null;
}

function Scaffold({ model, view }: DocumentSideProps) {
  const commands = useService(ICommandService);
  const text = useModelText(model);
  const headings = useMemo(() => readHeadings(text), [text]);
  const current = useCurrent(view, headings);
  const zoom = useObservable(sectionZoom);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [over, setOver] = useState<{ id: string; where: HeadingMove['where'] } | null>(null);
  const edit = (change: (markdown: string) => HeadingEdit): HeadingEdit => {
    const next = change(model.text);
    if (next.markdown !== model.text) model.setText(next.markdown, { origin: 'person' });
    return next;
  };
  const go = ({ start, bodyStart }: Heading) => {
    if (sectionZoom.get()?.uri === model.uri) sectionZoom.set(null);
    const anchor = nodeAt(model.uri, model.text, { start, end: Math.max(start + 1, bodyStart - 1) });
    if (anchor) view?.reveal(anchor);
  };
  const add = (to: string | null) => setEditing(edit((markdown) => addHeading(markdown, '새 절', { to, where: 'after' })).id);
  const least = Math.min(...headings.map(({ level }) => level));
  const wanted = query.trim().toLowerCase();
  const byId = new Map(headings.map((heading) => [heading.id, heading]));
  const isHidden = ({ parentId }: Heading): boolean => parentId !== null && (folded.has(parentId) || isHidden(byId.get(parentId)!));
  const shown = headings.filter((heading) => (wanted ? heading.title.toLowerCase().includes(wanted) : !isHidden(heading)));
  const placeOf = (event: React.DragEvent<HTMLElement>): HeadingMove['where'] => {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const at = (event.clientY - top) / height;
    return at < 0.3 ? 'before' : at > 0.7 ? 'after' : 'inside';
  };
  return (
    <div className="app-scaffold" data-side="scaffold">
      <div className="app-library-bar">
        <Input size="sm" type="search" aria-label="절 찾기" placeholder="절 찾기" value={query} onChange={(event) => setQuery(event.target.value)} />
        <Button variant="ghost" size="icon" aria-label="새 절" title="새 절" onClick={() => add(null)}><Icon name="plus" size={14} /></Button>
        <Button variant="ghost" size="icon" aria-label="아웃라인으로 보내기" title="아웃라인으로 보내기" onClick={() => commands.run(SendToOutline)}><Icon name="outline" size={14} /></Button>
      </div>
      <ul role="tree" aria-label="목차">
        {shown.map((heading) => {
          const { id, title, level } = heading;
          const hasChildren = headings.some(({ parentId }) => parentId === id);
          const index = headings.indexOf(heading);
          return (
            <li
              key={id} role="treeitem" aria-level={level - least + 1} aria-selected={id === current} aria-expanded={hasChildren ? !folded.has(id) : undefined}
              data-over={over?.id === id ? over.where : undefined} data-zoomed={(zoom?.uri === model.uri && zoom.heading === index) || undefined}
              style={{ paddingLeft: (level - least) * 14 }} draggable={editing !== id}
              onDragStart={(event) => { event.dataTransfer.setData(DRAG_TYPE, id); event.dataTransfer.setData(HEADING_DRAG_TYPE, JSON.stringify({ uri: model.uri, title })); markInline(event.dataTransfer); event.dataTransfer.effectAllowed = 'copyMove'; }}
              onDragOver={(event) => { if (event.dataTransfer.types.includes(DRAG_TYPE)) { event.preventDefault(); setOver({ id, where: placeOf(event) }); } }}
              onDragLeave={() => setOver(null)} onDragEnd={() => setOver(null)}
              onDrop={(event) => { event.preventDefault(); const moved = event.dataTransfer.getData(DRAG_TYPE); setOver(null); if (moved) edit((markdown) => moveHeading(markdown, moved, { to: id, where: placeOf(event) })); }}
            >
              <button type="button" className="app-scaffold-fold" tabIndex={-1} aria-label={`${title} ${folded.has(id) ? '펴기' : '접기'}`} hidden={!hasChildren} data-folded={folded.has(id) || undefined} onClick={() => setFolded((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; })}><Icon name="chevron-right" size={11} /></button>
              <button type="button" className="app-scaffold-dot" tabIndex={-1} aria-label={`${title}만 보기`} title="이 절만 보기" onClick={() => sectionZoom.set({ uri: model.uri, heading: index })} />
              {editing === id ? (
                <Rename title={title} onDone={(next) => { setEditing(null); if (next !== null && next !== title) edit((markdown) => renameHeading(markdown, id, next)); }} />
              ) : (
                <button
                  type="button" className="app-scaffold-title" title="누르면 이동 · 두 번 누르면 이름 고치기 · Tab으로 깊이 바꾸기"
                  onClick={(event) => event.detail < 2 && go(heading)} onDoubleClick={() => setEditing(id)}
                  onKeyDown={(event) => {
                    if (event.key === 'F2') setEditing(id);
                    else if (event.key === 'Tab') { event.preventDefault(); edit((markdown) => shiftHeading(markdown, id, event.shiftKey ? -1 : 1)); }
                  }}
                >{title || '제목 없음'}</button>
              )}
              <Menu.Root>
                <Menu.Trigger render={<Button variant="ghost" size="icon" aria-label={`${title} 더 보기`} />}><Icon name="more" size={12} /></Menu.Trigger>
                <Menu.Portal><Menu.Positioner align="end"><Menu.Popup>
                  <Menu.Item onClick={() => sectionZoom.set({ uri: model.uri, heading: index })}>이 절만 보기</Menu.Item>
                  <Menu.Item onClick={() => setEditing(id)}>이름 고치기</Menu.Item>
                  <Menu.Item onClick={() => add(id)}>아래에 새 절</Menu.Item>
                  <Menu.Item disabled={level <= 1} onClick={() => edit((markdown) => shiftHeading(markdown, id, -1))}>한 단계 위로</Menu.Item>
                  <Menu.Item disabled={level >= 6} onClick={() => edit((markdown) => shiftHeading(markdown, id, 1))}>한 단계 아래로</Menu.Item>
                  <Menu.Separator />
                  <Menu.Item onClick={() => edit((markdown) => removeHeading(markdown, id))}>본문까지 지우기</Menu.Item>
                </Menu.Popup></Menu.Positioner></Menu.Portal>
              </Menu.Root>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="app-empty">{wanted ? '맞는 절이 없습니다' : '제목이 없습니다. +로 절을 만드세요'}</p>}
    </div>
  );
}

function Rename({ title, onDone }: { title: string; onDone: (title: string | null) => void }) {
  const [text, setText] = useState(title);
  return <input autoFocus aria-label="절 이름" value={text} onFocus={(event) => event.target.select()} onChange={(event) => setText(event.target.value)} onBlur={() => onDone(text.trim() || null)} onKeyDown={({ key, nativeEvent }) => { if (nativeEvent.isComposing) return; if (key === 'Enter') onDone(text.trim() || null); else if (key === 'Escape') onDone(null); }} />;
}
