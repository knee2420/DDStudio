import './documentSide.css';
import type { Uri } from 'contracts';
import { Button } from 'design-kit/core/inputs/button';
import { useEffect, useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import {
  DEFAULT_DOCUMENT_SIDE,
  DocumentSideStatesSetting,
  getDocumentSides,
  getDocumentSideSections,
  ShowDocumentSide,
  type DocumentSideProps,
  type DocumentSideState,
} from '../../../common/documentSides';
import { IEditorService } from '../../../services/editor/common/editorService';
import { Icon } from '../../icons';

/** 탭(tabId)과 문서(uri) 조합마다 독립된 열림·선택 탭·폭 상태. 같은 문서를 두 탭에 열어도 UI 이벤트는 공유하지 않는다 */
const tabStates = new Map<string, ObservableValue<DocumentSideState>>();
const stateKey = (tabId: string, uri: Uri) => `${tabId}\0${uri}`;

function getTabSideState(tabId: string, uri: Uri, settings: ISettingsService): ObservableValue<DocumentSideState> {
  const key = stateKey(tabId, uri);
  let own = tabStates.get(key);
  if (!own) {
    const saved = settings.observe(DocumentSideStatesSetting).get()[uri];
    own = new ObservableValue<DocumentSideState>(saved ? { ...saved } : { ...DEFAULT_DOCUMENT_SIDE });
    tabStates.set(key, own);
  }
  return own;
}

function setTabSideState(tabId: string, uri: Uri, settings: ISettingsService, next: DocumentSideState): void {
  const own = getTabSideState(tabId, uri, settings);
  own.set(next);
  const all = settings.observe(DocumentSideStatesSetting).get();
  settings.set(DocumentSideStatesSetting, { ...all, [uri]: next });
}

export function releaseDocumentSide(tabId: string, uri: Uri): void {
  tabStates.delete(stateKey(tabId, uri));
}

registerAction(ShowDocumentSide, { title: '글 옆의 칸 펴고 접기', icon: 'panel-left', when: 'documentOpen', keybinding: 'Ctrl+Alt+S', menus: [{ id: MenuId.AppView, group: '2_document', order: 1 }] }, (accessor, input) => {
  const editors = accessor.get(IEditorService);
  const target = input?.tabId ? editors.tabs.get().find((tab) => tab.tabId === input.tabId) : editors.active.get();
  if (!target?.uri) return;
  const settings = accessor.get(ISettingsService);
  const now = getTabSideState(target.tabId, target.uri, settings).get();
  const next = input?.side !== undefined ? { ...now, open: true, side: input.side } : { ...now, open: !now.open };
  setTabSideState(target.tabId, target.uri, settings, next);
});

export function DocumentSideButton({ tabId, uri }: { tabId: string; uri: Uri }) {
  const commands = useService(ICommandService);
  const settings = useService(ISettingsService);
  const { open } = useObservable(getTabSideState(tabId, uri, settings));
  return <Button variant="ghost" size="icon" aria-label="글 옆의 칸" aria-pressed={open} title="목차, 서재, 노트" onClick={() => commands.run(ShowDocumentSide, { tabId })}><Icon name="panel-left" /></Button>;
}

/** 글 왼쪽의 칸. 열림·활성 탭·폭과 조작 이벤트는 각 탭(tabId)에만 속하며, 마지막 상태는 문서(uri)별로 기억한다 */
export function DocumentSide({ tabId, model, view }: DocumentSideProps & { tabId: string }) {
  const settings = useService(ISettingsService);
  const saved = useObservable(getTabSideState(tabId, model.uri, settings));
  const [dragged, setDragged] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);

  useEffect(() => () => releaseDocumentSide(tabId, model.uri), [tabId, model.uri]);

  const sides = getDocumentSides(model);
  const shown = sides.find(({ id }) => id === saved.side) ?? sides[0];
  if (!saved.open || !shown) return null;

  const update = (patch: Partial<DocumentSideState>) => setTabSideState(tabId, model.uri, settings, { ...saved, ...patch });
  const clamp = (width: number) => Math.round(Math.max(220, Math.min(460, width)));
  const resizeTo = (width: number) => update({ width: clamp(width) });
  return (
    <aside ref={box} className="app-document-side" aria-label="글 옆의 칸" style={{ width: dragged ?? saved.width }}>
      <header role="tablist" aria-label="글 옆의 칸">
        {sides.map(({ id, title, badge: Badge }) => <button key={id} type="button" role="tab" aria-selected={id === shown.id} onClick={() => update({ side: id })}>{title}{Badge && <Badge model={model} />}</button>)}
        <Button variant="ghost" size="icon" aria-label="칸 접기" title="접기" onClick={() => update({ open: false })}><Icon name="close" size={12} /></Button>
      </header>
      <div className="app-document-side-body">{getDocumentSideSections(shown.id).map((section) => <section.component key={section.id} model={model} view={view} />)}<shown.component key={`${shown.id}:${model.uri}`} model={model} view={view} /></div>
      <div
        onDoubleClick={() => resizeTo(DEFAULT_DOCUMENT_SIDE.width)}
        role="separator" aria-orientation="vertical" aria-label="칸의 폭" aria-valuenow={saved.width} aria-valuemin={220} aria-valuemax={460} tabIndex={0}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragged(saved.width); }}
        onPointerMove={(event) => dragged !== null && setDragged(clamp(event.clientX - box.current!.getBoundingClientRect().left))}
        onPointerUp={() => { if (dragged !== null) resizeTo(dragged); setDragged(null); }}
        onKeyDown={({ key }) => { if (key === 'ArrowLeft') resizeTo(saved.width - 16); else if (key === 'ArrowRight') resizeTo(saved.width + 16); }}
      />
    </aside>
  );
}
