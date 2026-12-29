import './documentSide.css';
import { Button } from 'design-kit/core/inputs/button';
import { useRef, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISettingsService } from '../../../../platform/settings/common/settings';
import { DocumentSideSetting, getDocumentSides, getDocumentSideSections, ShowDocumentSide, type DocumentSideProps } from '../../../common/documentSides';
import { Icon } from '../../icons';

registerAction(ShowDocumentSide, { title: '글 옆의 칸 펴고 접기', icon: 'panel-left', when: 'documentOpen', keybinding: 'Ctrl+Alt+S', menus: [{ id: MenuId.AppView, group: '2_document', order: 1 }] }, (accessor, input) => {
  const settings = accessor.get(ISettingsService);
  const now = settings.observe(DocumentSideSetting).get();
  settings.set(DocumentSideSetting, input ? { ...now, open: true, side: input.side } : { ...now, open: !now.open });
});

export function DocumentSideButton() {
  const commands = useService(ICommandService);
  const { open } = useObservable(useService(ISettingsService).observe(DocumentSideSetting));
  return <Button variant="ghost" size="icon" aria-label="글 옆의 칸" aria-pressed={open} title="목차, 서재, 노트" onClick={() => commands.run(ShowDocumentSide)}><Icon name="panel-left" /></Button>;
}

/** 글 왼쪽의 칸. 폭과 고른 칸은 모든 문서가 함께 쓴다 */
export function DocumentSide({ model, view }: DocumentSideProps) {
  const settings = useService(ISettingsService);
  const saved = useObservable(settings.observe(DocumentSideSetting));
  const [dragged, setDragged] = useState<number | null>(null);
  const box = useRef<HTMLElement>(null);
  const sides = getDocumentSides(model);
  const shown = sides.find(({ id }) => id === saved.side) ?? sides[0];
  if (!saved.open || !shown) return null;
  const clamp = (width: number) => Math.round(Math.max(220, Math.min(460, width)));
  const resizeTo = (width: number) => settings.set(DocumentSideSetting, { ...saved, width: clamp(width) });
  return (
    <aside ref={box} className="app-document-side" aria-label="글 옆의 칸" style={{ width: dragged ?? saved.width }}>
      <header role="tablist" aria-label="글 옆의 칸">
        {sides.map(({ id, title, badge: Badge }) => <button key={id} type="button" role="tab" aria-selected={id === shown.id} onClick={() => settings.set(DocumentSideSetting, { ...saved, side: id })}>{title}{Badge && <Badge model={model} />}</button>)}
        <Button variant="ghost" size="icon" aria-label="칸 접기" title="접기" onClick={() => settings.set(DocumentSideSetting, { ...saved, open: false })}><Icon name="close" size={12} /></Button>
      </header>
      <div className="app-document-side-body">{getDocumentSideSections(shown.id).map((section) => <section.component key={section.id} model={model} view={view} />)}<shown.component key={`${shown.id}:${model.uri}`} model={model} view={view} /></div>
      <div
        onDoubleClick={() => resizeTo(DocumentSideSetting.initial.width)}
        role="separator" aria-orientation="vertical" aria-label="칸의 폭" aria-valuenow={saved.width} aria-valuemin={220} aria-valuemax={460} tabIndex={0}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDragged(saved.width); }}
        onPointerMove={(event) => dragged !== null && setDragged(clamp(event.clientX - box.current!.getBoundingClientRect().left))}
        onPointerUp={() => { if (dragged !== null) resizeTo(dragged); setDragged(null); }}
        onKeyDown={({ key }) => { if (key === 'ArrowLeft') resizeTo(saved.width - 16); else if (key === 'ArrowRight') resizeTo(saved.width + 16); }}
      />
    </aside>
  );
}
