import { useEffect } from 'react';
import { blocksToMarkdown } from '../../common/blockActions';
import type { DocumentEditor } from '../../common/DocumentEditor';
import { readBlocks } from '../../common/markdownEditing';
import { hasBlock, insertBlockNodes, moveBlocks, nodesOf, withNewIds, type DropPlace } from '../../common/moveBlocks';
import { BLOCK, clearSelectedBlockIds, getSelectedBlockIds, isSelected, menuTargets, setSelectedBlockIds, topmostBlockIds } from '../blockMenuState';
import { BLOCKS_DRAG_TYPE } from '../../common/blockHandoff';
import { hideDropLine, showDropLine } from './dropLine';
import { findDropSpot, type DropSpot } from './dropSpot';
import { insertFiles } from './fileDrop';
import { takeLinked } from './linkedUndo';

const EDITOR = '.bn-editor';
/** 이미지 블록과, 다른 파일을 담은 블록의 그림. 문장 안의 그림은 글자처럼 다룬다 */
const IMAGE = ':is([data-content-type="image"], [data-content-type="documentEmbed"])';

/** 끌고 있는 블록들. 창에 하나뿐이고, 나란히 연 문서끼리도 이것으로 주고받는다 */
interface BlockDrag {
  editor: DocumentEditor;
  ids: readonly string[];
  /** 같은 문서를 연 다른 칸에서 그 블록들이 갖는 id. 다른 문서면 null */
  twins: Map<DocumentEditor, readonly string[] | null>;
  end: () => void;
}

const editors = new Set<DocumentEditor>();
let current: BlockDrag | null = null;

/** 이 편집기의 블록을 끌 수 있고, 끌어 온 것을 받게 한다 */
export function useBlockDrag(editor: DocumentEditor): void {
  useEffect(() => {
    if (editors.size === 0) listen();
    editors.add(editor);
    // 이미지는 손잡이가 아니라 몸통을 잡아도 끌린다
    const imageBlock = ({ target }: Event) => {
      if (!(target instanceof HTMLImageElement) || !editor.isEditable || target.closest(EDITOR) !== editor.domElement) return null;
      return target.closest(IMAGE)?.closest<HTMLElement>(BLOCK) ?? null;
    };
    // BlockNote는 이미지의 끌기를 꺼 두고, 누름도 막아 끌기가 시작되지 않는다. 누름을 넘기지 않고, 끌지 않고 떼면 직접 고른다
    const allowDrag = (event: MouseEvent) => {
      if (event.button !== 0 || event.shiftKey || !imageBlock(event)) return;
      (event.target as HTMLImageElement).draggable = true;
      event.stopPropagation();
    };
    const select = (event: MouseEvent) => {
      const block = event.shiftKey ? null : imageBlock(event);
      if (!block) return;
      editor.setTextCursorPosition(block.dataset['id']!);
      editor.focus();
    };
    const dragImage = (event: DragEvent) => {
      const block = imageBlock(event);
      if (!block) return;
      event.stopPropagation();
      startBlockDrag(editor, event, block.dataset['id']!);
    };
    const dom = editor.domElement;
    dom?.addEventListener('mousedown', allowDrag, true);
    dom?.addEventListener('click', select);
    dom?.addEventListener('dragstart', dragImage, true);
    return () => {
      dom?.removeEventListener('mousedown', allowDrag, true);
      dom?.removeEventListener('click', select);
      dom?.removeEventListener('dragstart', dragImage, true);
      editors.delete(editor);
      if (editors.size === 0) unlisten();
    };
  }, [editor]);
}

/** 고른 블록이 여럿이고 그중 하나를 잡았으면 모두, 글자를 여러 블록에 걸쳐 골랐으면 그 블록들, 아니면 잡은 블록 하나 */
function draggedIds(editor: DocumentEditor, blockId: string): string[] {
  const selected = getSelectedBlockIds(editor);
  if (selected.length > 0) return menuTargets(editor, blockId, selected);
  const spanned = topmostBlockIds(editor, (editor.getSelection()?.blocks ?? []).map(({ id }) => id));
  return spanned.length > 1 && isSelected(editor, blockId, spanned) ? spanned : [blockId];
}

export function startBlockDrag(editor: DocumentEditor, { dataTransfer }: { dataTransfer: DataTransfer | null }, blockId: string, onEnd?: () => void): void {
  if (!dataTransfer) return;
  current?.end();
  const ids = draggedIds(editor, blockId);
  const elements = ids.map((id) => editor.domElement?.querySelector<HTMLElement>(`${BLOCK}[data-id="${CSS.escape(id)}"]`)).filter((element) => element !== null && element !== undefined);
  dataTransfer.clearData();
  dataTransfer.setData('text/plain', blocksToMarkdown(editor, ids).trim());
  dataTransfer.setData(BLOCKS_DRAG_TYPE, JSON.stringify(ids));
  dataTransfer.effectAllowed = 'copyMove';
  const image = dragImage(editor, elements);
  dataTransfer.setDragImage(image, 12, 12);
  const drag: BlockDrag = {
    editor,
    ids,
    twins: new Map([[editor, ids]]),
    end: () => {
      if (current !== drag) return;
      current = null;
      image.remove();
      for (const element of elements) delete element.dataset['dragging'];
      hideDropLine();
      onEnd?.();
    },
  };
  current = drag;
  // 끌기가 시작되는 순간에 화면을 바꾸면 브라우저가 끌기를 그만둔다
  setTimeout(() => {
    image.remove();
    if (current === drag) for (const element of elements) element.dataset['dragging'] = 'true';
  });
}

/** 포인터를 따라다니는 그림. 여럿이면 앞의 몇 개와 개수를 보인다 */
function dragImage(editor: DocumentEditor, elements: readonly HTMLElement[]): HTMLElement {
  const card = document.createElement('div');
  card.className = 'dd-drag-image dd-editor bn-root bn-container';
  const body = card.appendChild(document.createElement('div'));
  body.className = editor.domElement!.className;
  // 불릿 같은 모습은 묶음 안에 있어야 나온다
  const group = body.appendChild(document.createElement('div'));
  group.className = 'bn-block-group';
  for (const element of elements.slice(0, 3)) group.appendChild(element.cloneNode(true));
  body.querySelectorAll('iframe, embed, object, video, audio').forEach((element) => element.remove());
  if (elements.length > 1) card.appendChild(document.createElement('b')).textContent = String(elements.length);
  return document.body.appendChild(card);
}

/** 그 자리의 글을 받을 편집기. 글 안에 넣은 편집기가 보기만 하는 것이면 그것을 담은 편집기다 */
function editorAt(target: EventTarget | null): DocumentEditor | null {
  if (!(target instanceof Element)) return null;
  const find = (dom: Element | null) => [...editors].find((editor) => editor.domElement === dom);
  for (let dom = target.closest(EDITOR); dom; dom = dom.parentElement?.closest(EDITOR) ?? null) {
    const editor = find(dom);
    if (editor?.isEditable) return editor;
  }
  if (target.closest(EDITOR)) return null;
  // 여백과 글 아래의 빈 곳. 스크롤되는 칸을 넘어서 찾지는 않는다
  for (let element: Element | null = target; element && element !== document.body; element = element.parentElement) {
    const inside = [...editors].filter(({ domElement }) => domElement && element!.contains(domElement) && !domElement.parentElement?.closest(EDITOR));
    if (inside.length > 0) return inside.length === 1 && inside[0]!.isEditable ? inside[0]! : null;
    if (/auto|scroll/.test(getComputedStyle(element).overflowY)) return null;
  }
  return null;
}

/** 같은 문서를 두 칸에 열었으면 한쪽에서만 옮긴다. 양쪽을 따로 고치면 서로의 변경을 덮는다 */
function idsIn(drag: BlockDrag, editor: DocumentEditor): readonly string[] | null {
  const known = drag.twins.get(editor);
  if (known !== undefined) return known;
  const uri = editor.services.currentDocument;
  const isSame = uri !== undefined && uri === drag.editor.services.currentDocument && editor.getMarkdown() === drag.editor.getMarkdown();
  const ids = isSame ? twinIds(drag.editor.document, editor.document, new Set(drag.ids)) : null;
  drag.twins.set(editor, ids?.length === drag.ids.length ? ids : null);
  return drag.twins.get(editor)!;
}
interface Tree {
  id: string;
  children: Tree[];
}
const twinIds = (from: readonly Tree[], to: readonly Tree[], ids: ReadonlySet<string>): string[] =>
  from.flatMap((block, index) => (!to[index] ? [] : ids.has(block.id) ? [to[index].id] : twinIds(block.children, to[index].children, ids)));

// 웹의 그림을 끌면 글(HTML)과 파일이 함께 온다. 그것은 편집기가 글로 받는다
const isFiles = ({ types }: DataTransfer) => types.includes('Files') && !types.some((type) => type.startsWith('text/') || type.startsWith('application/x-dd-'));

interface Aim {
  editor: DocumentEditor;
  spot: DropSpot | null;
  copy: boolean;
}
function aimAt(event: DragEvent): Aim | null {
  const isFile = !current && event.dataTransfer !== null && isFiles(event.dataTransfer);
  const editor = current || isFile ? editorAt(event.target) : null;
  if (!editor || (isFile && !editor.uploadFile)) return null;
  const copy = isFile || event.altKey || event.ctrlKey;
  const dragged = (current && idsIn(current, editor)) ?? [];
  // 열을 열 안에 넣지는 않는다
  const canSplit = current !== null && current.ids.every((id) => current!.editor.getBlock(id)?.type !== 'columns');
  return { editor, copy, spot: findDropSpot(editor, { x: event.clientX, y: event.clientY }, { dragged, copy, canSplit }) };
}

function onDragOver(event: DragEvent): void {
  const aim = aimAt(event);
  if (!aim) return hideDropLine();
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer!.dropEffect = aim.spot === null ? 'none' : aim.copy ? 'copy' : 'move';
  if (aim.spot) showDropLine(aim.spot.line);
  else hideDropLine();
}

function onDrop(event: DragEvent): void {
  const aim = aimAt(event);
  const drag = current;
  hideDropLine();
  if (!aim) return;
  event.preventDefault();
  event.stopPropagation();
  const files = drag ? [] : [...event.dataTransfer!.files];
  drag?.end();
  if (!aim.spot) return;
  if (drag) dropBlocks(drag, aim.editor, aim.spot.place, aim.copy);
  else void insertFiles(aim.editor, files, aim.spot.place);
  aim.editor.focus();
}

function dropBlocks(drag: BlockDrag, editor: DocumentEditor, place: DropPlace, copy: boolean): void {
  const { editor: source } = drag;
  const own = idsIn(drag, editor);
  const wasSelected = drag.ids.length > 1;
  clearSelectedBlockIds(source);
  const put = own ? moveBlocks(editor, own, place, { copy }) : sendBlocks(source, drag.ids, editor, place, copy);
  if (wasSelected && put.length > 0) setSelectedBlockIds(editor, put);
}

function sendBlocks(source: DocumentEditor, ids: readonly string[], target: DocumentEditor, place: DropPlace, copy: boolean): string[] {
  const nodes = readInto(target, source, ids).map((node) => (copy || hasBlock(target, node.attrs['id'] as string) ? withNewIds(node) : node));
  if (!insertBlockNodes(target, place, nodes)) return [];
  const put = nodes.map((node) => node.attrs['id'] as string);
  if (!copy) takeLinked(source, ids, target, put);
  return put;
}

/** 받는 편집기가 모르는 블록이 있으면 저장하는 표기로 옮긴다 */
function readInto(target: DocumentEditor, source: DocumentEditor, ids: readonly string[]) {
  try {
    return nodesOf(source, ids).map((node) => {
      const read = target.pmSchema.nodeFromJSON(node.toJSON());
      read.check();
      return read;
    });
  } catch {
    return readBlocks(target, blocksToMarkdown(source, ids)).blocks.map(withNewIds);
  }
}

const onDragEnd = () => {
  current?.end();
  hideDropLine();
};
// 손잡이가 사라지면 dragend가 오지 않는다. 단추를 뗀 채 움직이면 끝난 것이다
const onPointerMove = ({ buttons }: PointerEvent) => {
  if (buttons !== 0) return;
  current?.end();
  hideDropLine();
};
const onDragLeave = ({ relatedTarget }: DragEvent) => {
  if (relatedTarget === null) hideDropLine();
};

// 편집기, 화면 나누기, 앱의 다른 곳보다 먼저 듣는다. 블록을 받을 편집기가 없으면 그대로 흘려보낸다
function listen(): void {
  window.addEventListener('dragover', onDragOver, true);
  window.addEventListener('drop', onDrop, true);
  window.addEventListener('dragend', onDragEnd, true);
  window.addEventListener('dragleave', onDragLeave, true);
  window.addEventListener('pointermove', onPointerMove, true);
}
function unlisten(): void {
  window.removeEventListener('dragover', onDragOver, true);
  window.removeEventListener('drop', onDrop, true);
  window.removeEventListener('dragend', onDragEnd, true);
  window.removeEventListener('dragleave', onDragLeave, true);
  window.removeEventListener('pointermove', onPointerMove, true);
}
