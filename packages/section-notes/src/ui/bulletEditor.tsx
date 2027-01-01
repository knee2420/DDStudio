import { Pressable } from 'design-kit/core/inputs/pressable';
import { Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import type { NoteMaterial, SectionNote } from '../contract/note';
import type { SourcePick } from '../contract/sources';
import { createBullet, indentBullet, insertBullets, readBullets, removeBullets, shiftBullets, splitBullet, visibleBullets, writeBullets, type Bullet } from '../core/bullets';
import { keyOf, kindOf } from '../core/noteSources';
import { plainNote, refIdsOf, refToken, withoutRef } from '../core/noteText';
import { caretIn, drawLine, readLine, setCaret } from './bulletLine';
import { useFoundSources, useHost, useNoteActions } from './host';
import { SourceIcon } from './sources';

const ofUri = (uri: string): NoteMaterial => ({ title: uri.split('/').at(-1)!, quote: '', detail: '', uri, sourceId: null, url: null, anchor: null });
const ofUrl = (url: string, title: string): NoteMaterial => ({ title, quote: '', detail: '', uri: null, sourceId: null, url, anchor: null });

interface Asked {
  id: string;
  /** 어디서 찾는지. `SourcePlace`의 id */
  from: string;
  pick: SourcePick;
  query: string;
  /** 부르는 글자까지 바꿀 자리 */
  start: number;
  end: number;
}

/** 메모의 지침을 적는 불릿. 자료를 글 사이에 칩으로 끼운다 */
export function BulletEditor({ note, autoFocus = false, isLarge = false }: { note: SectionNote; autoFocus?: boolean; isLarge?: boolean }) {
  const host = useHost();
  const { canEdit } = host;
  const places = host.sourcePlaces.flatMap(({ id, pick }) => (pick ? [{ id, pick }] : []));
  const keys = places.map(({ pick }) => pick.key.replace(/[\\\]^-]/g, '\\$&')).join('');
  const calls = keys === '' ? null : new RegExp(`(^|\\s)([${keys}])([^\\s${keys}]*)$`);
  const hint = [...places.map(({ pick }) => `${pick.key} ${pick.hint}`), 'Enter 새 불릿'].join(' · ');
  const { generate } = useNoteActions(note);
  const box = useRef<HTMLDivElement>(null);
  const [bullets, setBullets] = useState(() => readBullets(note.text));
  const [picked, setPicked] = useState<{ from: string; to: string } | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [chosen, setChosen] = useState(0);
  const found = useFoundSources(note, asked?.from ?? null, asked?.query ?? '');
  /** 여기서 마지막으로 내보낸 글. 다르면 바깥(본문의 창이나 옆 칸)에서 고친 것이다 */
  const sent = useRef(note.text);
  const now = useRef({ bullets, refs: note.refs });
  now.current = { bullets, refs: note.refs };
  const focus = useRef<{ id: string; at: number } | null>(autoFocus ? { id: bullets.at(-1)!.id, at: Infinity } : null);
  const dragging = useRef<string | null>(null);

  useEffect(() => {
    if (note.text === sent.current) return;
    sent.current = note.text;
    setBullets(readBullets(note.text));
  }, [note.text]);
  useLayoutEffect(() => {
    const wanted = focus.current;
    const line = wanted && lineOf(wanted.id);
    if (!line) return;
    focus.current = null;
    setCaret(line, wanted.at === Infinity ? readLine(line).length : wanted.at);
  });
  useEffect(() => setChosen(0), [asked?.query, asked?.from]);
  useEffect(() => {
    if (!picked) return;
    const down = ({ target }: MouseEvent) => !box.current?.contains(target as Node) && setPicked(null);
    document.addEventListener('mousedown', down, true);
    return () => document.removeEventListener('mousedown', down, true);
  }, [picked]);

  const lineOf = (id: string): HTMLElement | null => box.current?.querySelector(`[data-bullet="${id}"] [role="textbox"]`) ?? null;
  const change = (next: readonly Bullet[], at?: { id: string; at: number }, refs = now.current.refs) => {
    const text = writeBullets(next);
    const used = new Set(refIdsOf(text));
    if (at) focus.current = at;
    now.current = { bullets: [...next], refs };
    setBullets([...next]);
    if (text === sent.current) return;
    sent.current = text;
    host.edit(note.noteId, { text, refs: Object.fromEntries(Object.entries(refs).filter(([id]) => used.has(id))) });
  };
  /** 자료에 번호를 붙여 글에 끼울 표시로. 이미 있는 자료면 그 번호를 쓴다 */
  const tokensOf = (materials: readonly NoteMaterial[]): { tokens: string[]; refs: SectionNote['refs'] } => {
    const refs = { ...now.current.refs };
    const tokens = materials.map((material) => {
      let id = Object.keys(refs).find((each) => keyOf(refs[each]!) === keyOf(material));
      if (!id) {
        let next = 1;
        while (refs[`r${next}`]) next += 1;
        refs[(id = `r${next}`)] = material;
      }
      return refToken(id, material.title);
    });
    return { tokens, refs };
  };
  const replaceText = (id: string, text: string): Bullet[] => now.current.bullets.map((bullet) => (bullet.id === id ? { ...bullet, text } : bullet));
  const choose = (material: NoteMaterial) => {
    const own = asked && now.current.bullets.find(({ id }) => id === asked.id);
    if (!own) return;
    const { tokens, refs } = tokensOf([material]);
    const text = `${own.text.slice(0, asked.start)}${tokens[0]} ${own.text.slice(asked.end).trimStart()}`;
    setAsked(null);
    change(replaceText(own.id, text), { id: own.id, at: asked.start + tokens[0]!.length + 1 }, refs);
  };
  const input = (id: string, line: HTMLElement) => {
    const text = readLine(line);
    if (text === '' && line.childNodes.length > 0) line.replaceChildren();
    change(replaceText(id, text));
    const caret = caretIn(line);
    const call = caret && calls?.exec(text.slice(0, caret.end));
    const place = call && places.find(({ pick }) => pick.key === call[2]);
    setAsked(place ? { id, from: place.id, pick: place.pick, query: call[3]!, start: caret.end - call[3]!.length - 1, end: caret.end } : null);
  };

  const visible = visibleBullets(bullets);
  const pickedIds = (() => {
    if (!picked) return new Set<string>();
    const [a, b] = [visible.findIndex(({ bullet }) => bullet.id === picked.from), visible.findIndex(({ bullet }) => bullet.id === picked.to)];
    return new Set(visible.slice(Math.min(a, b), Math.max(a, b) + 1).map(({ bullet }) => bullet.id));
  })();
  const pick = (from: string, to: string) => {
    setPicked({ from, to });
    setAsked(null);
    getSelection()?.removeAllRanges();
    box.current?.focus();
  };
  const pickAll = () => pick(visible[0]!.bullet.id, visible.at(-1)!.bullet.id);

  const keyOnPicked = (event: KeyboardEvent) => {
    if (pickedIds.size === 0 || !canEdit) return;
    const isCommand = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (key === 'escape') setPicked(null);
    else if (isCommand && key === 'a') pickAll();
    else if (isCommand && (key === 'c' || key === 'x')) {
      void navigator.clipboard.writeText(plainNote(writeBullets(bullets.filter(({ id }) => pickedIds.has(id))))).catch((error: unknown) => host.fail(error));
      if (key === 'x') remove();
    } else if (key === 'tab') change(shiftBullets(bullets, pickedIds, event.shiftKey ? -1 : 1));
    else if (key === 'backspace' || key === 'delete') remove();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const remove = () => {
    const next = removeBullets(bullets, pickedIds);
    setPicked(null);
    change(next.bullets, { id: next.focus, at: Infinity });
  };

  const keyOnLine = (event: KeyboardEvent<HTMLElement>, at: number) => {
    if (event.nativeEvent.isComposing) return;
    const line = event.currentTarget;
    const bullet = bullets[at]!;
    const caret = caretIn(line);
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    if (asked && found.length > 0) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) { setChosen((chosen + step + found.length) % found.length); return stop(); }
      if (event.key === 'Enter' || event.key === 'Tab') { choose(found[chosen]!); return stop(); }
    }
    if (asked && event.key === 'Escape') { setAsked(null); return stop(); }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { generate(); return stop(); }
    if (event.key === 'Enter' && !event.shiftKey) {
      const text = readLine(line);
      const next = splitBullet(bullets, at, text.slice(0, caret?.start), caret ? text.slice(caret.end) : '');
      setAsked(null);
      change(next.bullets, { id: next.focus, at: 0 });
      return stop();
    }
    if (event.key === 'Enter') return stop();
    if (event.key === 'Tab') { change(indentBullet(bullets, at, event.shiftKey ? -1 : 1)); return stop(); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && caret && (bullet.text === '' || (caret.start === 0 && caret.end === bullet.text.length))) { pickAll(); return stop(); }
    if (event.key === 'Backspace' && caret?.start === 0 && caret.end === 0) {
      if (bullet.depth > 0) change(indentBullet(bullets, at, -1), { id: bullet.id, at: 0 });
      else if (at > 0) {
        // 앞 줄에 이어 붙인다
        const before = bullets[at - 1]!;
        change(bullets.filter((_, own) => own !== at).map((each) => (each === before ? { ...each, text: each.text + bullet.text } : each)), { id: before.id, at: before.text.length });
      }
      return stop();
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const own = visible.findIndex(({ index: each }) => each === at);
      const next = visible[own + (event.key === 'ArrowUp' ? -1 : 1)]?.bullet;
      if (!next) return;
      if (event.shiftKey) pick(bullet.id, next.id);
      else setCaret(lineOf(next.id)!, next.text.length);
      stop();
    }
  };

  const paste = (event: ClipboardEvent<HTMLElement>, at: number) => {
    event.preventDefault();
    const lines = event.clipboardData.getData('text/plain').replace(/\r/g, '').trimEnd();
    if (!lines.includes('\n')) return void document.execCommand('insertText', false, lines);
    const added = readBullets(lines);
    change(insertBullets(bullets, at, added), { id: added.at(-1)!.id, at: Infinity });
  };

  /** 아웃라인의 불릿은 줄로, 그 안의 링크와 놓은 파일, 웹 주소는 자료로 */
  const drop = async (data: DataTransfer, at: number) => {
    if (!canEdit) return;
    const files = [...data.files];
    const markdown = data.getData('text/markdown');
    const dragged = host.readDrag((type) => data.getData(type));
    const url = URL.parse(data.getData('text/uri-list').split('\n')[0]!.trim());
    const plain = data.getData('text/plain');
    const insert = (added: Bullet[], refs = now.current.refs) => change(insertBullets(now.current.bullets, at, added), { id: added.at(-1)!.id, at: Infinity }, refs);
    const insertMaterials = (materials: readonly NoteMaterial[]) => {
      if (materials.length === 0) return;
      const { tokens, refs } = tokensOf(materials);
      insert(tokens.map((token) => createBullet(`${token} `)), refs);
    };
    if (markdown) {
      const known: NoteMaterial[] = [];
      const marked = markdown.replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_all, target?: string, alias?: string, name?: string, address?: string) => {
        known.push(address ? ofUrl(address, name!) : { ...ofUri(host.resolveLink(target!, note.uri)), title: alias ?? target! });
        return `\u0000${known.length - 1}\u0000`;
      });
      const { tokens, refs } = tokensOf(known);
      insert(readBullets(marked.replace(/\u0000(\d+)\u0000/g, (_all, at: string) => tokens[Number(at)]!).trimEnd()), refs);
    } else if (dragged.length > 0) insertMaterials(dragged);
    else if (files.length > 0) insertMaterials(await host.upload(files));
    else if (url && /^https?:$/.test(url.protocol)) insertMaterials([ofUrl(url.href, url.hostname)]);
    else if (plain.trim()) insert(readBullets(plain.trimEnd()));
  };

  const start = (event: PointerEvent, id: string) => {
    if (event.button !== 0 || (event.target as Element).closest('button, [data-ref]')) return;
    const active = document.activeElement?.closest<HTMLElement>('[data-bullet]')?.dataset.bullet;
    if (event.shiftKey && active) { event.preventDefault(); return pick(active, id); }
    dragging.current = id;
    setPicked(null);
  };
  return (
    <div
      ref={box} className="sn-bullets" data-own-drop={canEdit ? '' : undefined} role="group" aria-label="지침" tabIndex={-1} onKeyDown={keyOnPicked}
      onDragOver={(event: DragEvent) => { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'copy'; }}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        event.stopPropagation();
        const id = (event.target as Element).closest<HTMLElement>('[data-bullet]')?.dataset.bullet;
        const at = bullets.findIndex((bullet) => bullet.id === id);
        void drop(event.dataTransfer, at < 0 ? bullets.length - 1 : at).catch((error: unknown) => host.fail(error));
      }}
    >
      {visible.map(({ bullet, index: at, hasChildren }) => (
        <div
          key={bullet.id} data-bullet={bullet.id} data-picked={pickedIds.has(bullet.id) || undefined} style={{ paddingLeft: bullet.depth * 16 }}
          onPointerDown={(event) => start(event, bullet.id)}
          onPointerEnter={(event) => { if (event.buttons === 1 && dragging.current !== null && dragging.current !== bullet.id) pick(dragging.current, bullet.id); }}
          onPointerUp={() => { dragging.current = null; }}
        >
          <Pressable tabIndex={-1} aria-label={bullet.isFolded ? '하위 펴기' : '하위 접기'} disabled={!hasChildren} data-folded={(hasChildren && bullet.isFolded) || undefined} onClick={() => setBullets(bullets.map((each) => (each === bullet ? { ...each, isFolded: !each.isFolded } : each)))}><i /></Pressable>
          <Line
            canEdit={canEdit} text={bullet.text} label={`지침 ${at + 1}`} placeholder={bullets.length === 1 ? hint : ''}
            onInput={(line) => input(bullet.id, line)}
            onKeyDown={(event) => keyOnLine(event, at)}
            onPaste={(event) => paste(event, at)}
            onRemove={(ref) => change(replaceText(bullet.id, withoutRef(bullet.text, ref)), { id: bullet.id, at: Infinity })}
            onOpen={(ref) => { const material = note.refs[ref]; if (material) host.open(material); }}
            onBlur={() => setAsked(null)}
          />
        </div>
      ))}
      {asked && (
        <ul className="sn-choices" role="listbox" aria-label={asked.pick.list}>
          {found.map((material, at) => (
            <li key={keyOf(material)} role="option" aria-selected={at === chosen} onMouseEnter={() => setChosen(at)} onMouseDown={(event) => { event.preventDefault(); choose(material); }}>
              <SourceIcon kind={kindOf(material)} size={13} /> <span>{material.title}</span><small>{material.detail}</small>
            </li>
          ))}
          {found.length === 0 && <li className="sn-empty">{asked.pick.nothing}</li>}
        </ul>
      )}
      {isLarge && canEdit && <Pressable className="sn-add-bullet" onClick={() => { const added = createBullet(); change([...bullets, added], { id: added.id, at: 0 }); }}><Plus size={12} aria-hidden /> 항목 추가</Pressable>}
    </div>
  );
}

/** 한 줄. DOM이 지금 글이고, 바깥에서 바뀐 때만 다시 그린다. 한글을 조합하는 동안 건드리지 않으려는 것이다 */
function Line({ canEdit, text, label, placeholder, onInput, onKeyDown, onPaste, onRemove, onOpen, onBlur }: { canEdit: boolean; text: string; label: string; placeholder: string; onInput: (line: HTMLElement) => void; onKeyDown: (event: KeyboardEvent<HTMLElement>) => void; onPaste: (event: ClipboardEvent<HTMLElement>) => void; onRemove: (ref: string) => void; onOpen: (ref: string) => void; onBlur: () => void }) {
  const line = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (readLine(line.current!) !== text) drawLine(line.current!, text);
  }, [text]);
  return (
    <div
      ref={line} contentEditable={canEdit} suppressContentEditableWarning role="textbox" aria-label={label} data-placeholder={placeholder || undefined} spellCheck={false}
      onInput={(event) => onInput(event.currentTarget)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onBlur={onBlur}
      onClick={({ target }) => {
        const ref = (target as Element).closest<HTMLElement>('[data-ref]')?.dataset.ref;
        if (ref === undefined) return;
        if ((target as Element).closest('[data-remove]')) { if (canEdit) onRemove(ref); }
        else onOpen(ref);
      }}
    />
  );
}
