import { Button } from 'design-kit/core/inputs/button';
import { PanelLeft, X } from 'lucide-react';
import type { SectionNote } from '../contract/note';
import { hasThumbnail } from '../core/noteSources';
import { BulletEditor } from './bulletEditor';
import { useHost } from './host';
import { AddSource, GenerateButton, NoteNumber, ResolveButton } from './noteCard';
import { SourceIcon, Thumbnail } from './sources';

/** 글 위에 뜨는 창의 안쪽. 어디에 띄울지는 앱이 정한다 */
export function NotePopup({ note, number, isSaved, onEnlarge, onClose }: { note: SectionNote; number: number; /** 새로 적는 중이면 아직 완료할 수 없다 */ isSaved: boolean; onEnlarge: () => void; onClose: () => void }) {
  const host = useHost();
  const checked = host.sourcesOf(note).filter(({ isChecked }) => isChecked);
  const pictures = checked.filter(({ material }) => hasThumbnail(material));
  const rest = checked.filter(({ material }) => !hasThumbnail(material));
  return (
    <div className="sn-popup">
      <header>
        <span className="sn-title"><NoteNumber number={number} /><span>{note.title}</span></span>
        <Button size="xs" variant="ghost" aria-label="왼쪽 노트에서 크게 보기" title="왼쪽 노트에서 크게 보기" onClick={() => onEnlarge()}><PanelLeft size={13} aria-hidden /></Button>
        {isSaved && <ResolveButton note={note} />}
        <Button size="xs" variant="ghost" aria-label="닫기" title="닫기" onClick={() => onClose()}><X size={13} aria-hidden /></Button>
      </header>
      <BulletEditor note={note} autoFocus />
      {pictures.length > 0 && <div className="sn-thumbnails">{pictures.map(({ key, material }) => <Thumbnail key={key} material={material} from={note.uri} />)}</div>}
      {rest.length > 0 && <div className="sn-given">{rest.slice(0, 4).map(({ key, material, kind }) => <button key={key} type="button" title={`${material.title} 열기`} onClick={() => host.open(material)}><SourceIcon kind={kind} size={10} /><span>{material.title}</span></button>)}{rest.length > 4 && <small>외 {rest.length - 4}개</small>}</div>}
      <footer><AddSource note={note} /><GenerateButton note={note} isCompact /></footer>
    </div>
  );
}
