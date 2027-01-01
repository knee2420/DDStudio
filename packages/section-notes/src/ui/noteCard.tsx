import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Checkbox } from 'design-kit/core/inputs/checkbox';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Disclosure } from 'design-kit/core/layout/collapsible';
import { Menu } from 'design-kit/core/overlays/menu';
import { ArrowRight, Check, ChevronDown, ChevronRight, CircleCheck, Copy, FolderSearch, Library, Plus, Square, StickyNote, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NoteMaterial, SectionNote } from '../contract/note';
import type { SourcePick, SourcePlace } from '../contract/sources';
import { addSources, hasThumbnail, keyOf, kindOf, toggleAll, toggleOne } from '../core/noteSources';
import { noteLines, plainNote, refIdsOf, withoutRef } from '../core/noteText';
import { BulletEditor } from './bulletEditor';
import { useFoundSources, useHost, useNoteActions } from './host';
import { SourceIcon, Thumbnail } from './sources';

export const NoteNumber = ({ number }: { number: number }) => <b className="sn-number">{number}</b>;
export function ResolveButton({ note }: { note: SectionNote }) {
  const { resolve } = useNoteActions(note);
  return <IconButton size="xs" label="완료 처리" title="완료 처리: 본문의 번호를 숨기고 히스토리로 옮깁니다" onClick={resolve}><CircleCheck size={14} aria-hidden /></IconButton>;
}
export function CopyButton({ note }: { note: SectionNote }) {
  const host = useHost();
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = async () => {
    await navigator.clipboard.writeText(plainNote(note.text).trim() || note.title);
    setIsCopied(true);
    host.notify('메모 내용을 클립보드에 복사했습니다');
  };
  return <IconButton size="xs" label="메모 내용 복사" onClick={() => void copy().catch((error: unknown) => host.fail(error))}>{isCopied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}</IconButton>;
}

type PickablePlace = SourcePlace & { pick: SourcePick };
const isPickable = (place: SourcePlace): place is PickablePlace => place.pick !== undefined;
const PickIcon = ({ icon }: Pick<SourcePick, 'icon'>) => (icon === 'library' ? <Library size={13} aria-hidden /> : <FolderSearch size={13} aria-hidden />);

/** `+ 자료 추가`. 더한 것은 체크 목록에만 들어가고 지침은 건드리지 않는다 */
export function AddSource({ note }: { note: SectionNote }) {
  const host = useHost();
  const { run } = useNoteActions(note);
  const [from, setFrom] = useState<PickablePlace | null>(null);
  const add = (materials: readonly NoteMaterial[], where = '출처 목록') => {
    if (materials.length === 0) return;
    host.edit(note.noteId, addSources(note, materials));
    host.notify(materials.length === 1 ? `「${materials[0]!.title}」을(를) ${where}에 추가했습니다` : `파일 ${materials.length}건을 ${where}에 추가했습니다`);
  };
  const upload = async () => add(await host.upload(null));
  const openPicker = async (place: PickablePlace) => {
    const { empty } = place.pick;
    if (empty !== undefined && (await host.find(note, place.id, '')).length === 0) host.notify(empty);
    else setFrom(place);
  };
  return (
    <div className="sn-add">
      <Menu.Root>
        <Menu.Trigger render={<Button size="xs" variant="ghost" />}><Plus size={12} aria-hidden /> 자료 추가</Menu.Trigger>
        <Menu.Portal><Menu.Positioner align="start"><Menu.Popup>
          {host.sourcePlaces.filter(isPickable).map((place) => <Menu.Item key={place.id} onClick={() => run(openPicker(place))}><PickIcon icon={place.pick.icon} /> {place.pick.menu} <kbd>{place.pick.key}</kbd></Menu.Item>)}
          <Menu.Item onClick={() => run(upload())}><Upload size={13} aria-hidden /> 외부 파일 추가 (로컬)</Menu.Item>
        </Menu.Popup></Menu.Positioner></Menu.Portal>
      </Menu.Root>
      {from && <SourcePicker note={note} place={from} onPick={(material) => { add([material], `${from.title} 목록`); setFrom(null); }} onClose={() => setFrom(null)} />}
    </div>
  );
}
function SourcePicker({ note, place, onPick, onClose }: { note: SectionNote; place: PickablePlace; onPick: (material: NoteMaterial) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const found = useFoundSources(note, place.id, query);
  const label = place.pick.search;
  return (
    <div className="sn-picker" role="group" aria-label={label} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); } }}>
      <Input size="sm" autoFocus aria-label={label} placeholder={label} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && found[0]) onPick(found[0]); }} onBlur={({ relatedTarget, currentTarget }) => !currentTarget.closest('.sn-picker')?.contains(relatedTarget) && onClose()} />
      <ul className="sn-choices" role="listbox" aria-label={label}>
        {found.map((material) => <li key={keyOf(material)} role="option" aria-selected={false} onMouseDown={(event) => { event.preventDefault(); onPick(material); }}><SourceIcon kind={kindOf(material)} size={13} /> <span>{material.title}</span><small>{material.detail}</small></li>)}
        {found.length === 0 && <li className="sn-empty">맞는 자료가 없습니다</li>}
      </ul>
    </div>
  );
}

/** 이번에 읽힐 자료. 모두 켜진 채로 시작하고, 끈 것만 기억한다 */
function Sources({ note }: { note: SectionNote }) {
  const host = useHost();
  const sources = host.sourcesOf(note);
  const checked = sources.filter(({ isChecked }) => isChecked).length;
  return (
    <div className="sn-sources">
      <div className="sn-sources-bar">
        <AddSource note={note} />
        {sources.length > 0 && <Pressable onClick={() => host.edit(note.noteId, { excluded: toggleAll(sources) })}><span aria-label="고른 자료">{checked}/{sources.length}</span> · {checked === sources.length ? '모두 해제' : '모두 선택'}</Pressable>}
      </div>
      {sources.length === 0 && <p className="sn-empty">자료를 추가하면 그 내용을 근거로 씁니다</p>}
      {host.sourcePlaces.map(({ id, title, isOpen }) => {
        const own = sources.filter(({ placeId }) => placeId === id);
        if (own.length === 0) return null;
        return (
          <Disclosure key={id} defaultOpen={isOpen} summary={<>{title} <span className="sn-count">{own.length}</span></>}>
            <ul aria-label={title}>
              {own.map(({ key, material, kind, isChecked }) => (
                <li key={key} data-off={!isChecked || undefined}>
                  <SourceIcon kind={kind} size={13} />
                  <Pressable title={material.quote || material.uri || material.url || material.title} onClick={() => host.open(material)}>{material.title}</Pressable>
                  <Checkbox aria-label={`${material.title} 참고 포함`} checked={isChecked} onCheckedChange={() => host.edit(note.noteId, { excluded: toggleOne(note.excluded, key) })} />
                </li>
              ))}
            </ul>
          </Disclosure>
        );
      })}
    </div>
  );
}

/** 체크 목록과 지침, 생성. 카드와 크게 보기가 함께 쓴다 */
export function NoteBody({ note, isLarge = false }: { note: SectionNote; isLarge?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const count = noteLines(note.text).length;
  return (
    <>
      <Sources note={note} />
      <section className="sn-guide" aria-label="지침 · 메모">
        <Pressable aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          <StickyNote size={14} aria-hidden /> 지침 · 메모 {isOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
          <small>{isOpen ? '접기' : count > 0 ? `${count}줄` : '추가'}</small>
        </Pressable>
        {isOpen && <BulletEditor note={note} isLarge={isLarge} />}
      </section>
      {isLarge && <Referenced note={note} />}
      <footer className="sn-foot"><GenerateButton note={note} /></footer>
    </>
  );
}
export function GenerateButton({ note, isCompact = false }: { note: SectionNote; isCompact?: boolean }) {
  const host = useHost();
  const { generate } = useNoteActions(note);
  const isWorking = host.workingId === note.noteId;
  if (isWorking) return <Button size="sm" variant="outline" onClick={() => host.stop()}><Square size={12} aria-hidden /> 쓰는 중 · 멈추기</Button>;
  if (isCompact) return <Button size="xs" variant="primary" aria-label="생성" title="이 내용으로 쓰기 (Ctrl+Enter)" onClick={generate}><ArrowRight size={13} aria-hidden /></Button>;
  return <Button size="sm" variant="primary" onClick={generate}>이 출처로 생성</Button>;
}

/** 지침에 끼운 자료. 그림과 PDF는 격자로, 나머지는 줄로 */
function Referenced({ note }: { note: SectionNote }) {
  const host = useHost();
  const all = refIdsOf(note.text).flatMap((id) => (note.refs[id] ? [{ id, material: note.refs[id] }] : []));
  if (all.length === 0) return null;
  const remove = (id: string) => host.edit(note.noteId, { text: withoutRef(note.text, id) });
  const [pictures, rest] = [all.filter(({ material }) => hasThumbnail(material)), all.filter(({ material }) => !hasThumbnail(material))];
  const Remove = ({ id, title }: { id: string; title: string }) => <Pressable aria-label={`${title} 지침에서 빼기`} onClick={() => remove(id)}><X size={11} aria-hidden /></Pressable>;
  return (
    <section className="sn-referenced" aria-label="프롬프트에 포함된 자료">
      <h4>프롬프트에 포함된 자료 ({all.length})</h4>
      {pictures.length > 0 && <ul data-view="grid">{pictures.map(({ id, material }) => <li key={id}><Thumbnail material={material} from={note.uri} /><span>{material.title}</span><Remove id={id} title={material.title} /></li>)}</ul>}
      {rest.length > 0 && <ul>{rest.map(({ id, material }) => <li key={id}><SourceIcon kind={kindOf(material)} size={13} /><Pressable onClick={() => host.open(material)}>{material.title}</Pressable><Remove id={id} title={material.title} /></li>)}</ul>}
    </section>
  );
}
