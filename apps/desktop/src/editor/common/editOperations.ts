import type { EditOperation, Uri } from 'contracts';
import type { EditorErrorCode } from 'editor-blocknote';
import { applyPatch, flatToTree, parseOutline, parseOutlineToNodes, serializeOutline, toNodeInputs, treeToFlat, type FlatOutlineTree, type TreePatchRequest } from 'editor-outline';
import { AppError } from '../../platform/ipc/common/appError';
import { readTextTree, type TextBlock } from './documentText';
import { isMarkdown, isOutline } from './editorRegistry';
import { requireMarkdownEngine } from './markdownEngine';

const changed = (message: string) => new AppError('text_changed', message);
const invalid = (message: string) => new AppError('invalid', message);

/**
 * 할 일들을 글에 적용한다. 블록 번호는 모두 처음 글의 것이다.
 * 하나라도 안 되면 아무것도 바꾸지 않고 던진다
 */
export function applyOperations(uri: Uri, text: string, operations: readonly EditOperation[]): string {
  return isOutline(uri) ? applyToOutline(text, operations) : applyToText(uri, text, operations);
}

/** 이 불릿의 맨 아래 하위로 넣는다. 불릿이 없으면 문서 끝에 */
export function insertUnder(text: string, nodeId: string | null, content: string): string {
  const parsed = parseOutline(text);
  if (!parsed.success) throw invalid('아웃라인으로 읽을 수 없는 파일입니다');
  const tree = treeToFlat(parsed.document.rootNodes);
  const parent = (nodeId === null ? undefined : tree.nodes.get(nodeId)) ?? tree.nodes.get('root')!;
  const last = parent.childIds.at(-1);
  const outcome = applyPatch(tree, [{ op: 'insert_after', targetId: last ?? parent.id, items: toNodeInputs(parseOutlineToNodes(content)), inside: last === undefined }]);
  if (!outcome.results[0]?.ok) throw changed(outcome.results[0]?.error ?? '넣지 못했습니다');
  return serializeOutline({ ...parsed.document, rootNodes: flatToTree(outcome.tree) });
}

function nthIndex(text: string, wanted: string, nth: number): number {
  let at = -1;
  for (let count = 0; count < nth; count += 1) {
    at = text.indexOf(wanted, at + 1);
    if (at < 0) return -1;
  }
  return at;
}

/**
 * 글 한 덩이와 그 뒤의 빈 줄. 컨테이너면 `children`으로 계층 구조를 유지한다.
 * `serializePart(part)`를 이어 붙이면 원본 글과 1바이트도 다르지 않다.
 */
interface EditablePart {
  nodeId: string | null;
  type: string;
  open: string;
  children: EditablePart[] | null;
  close: string;
  text: string;
  gap: string;
}

function buildPartTree(text: string, blocks: readonly TextBlock[]): { head: string; parts: EditablePart[] } {
  const byParent = new Map<string | null, TextBlock[]>();
  for (const block of blocks) {
    const list = byParent.get(block.parentId) ?? [];
    list.push(block);
    byParent.set(block.parentId, list);
  }

  const buildList = (parentId: string | null, regionEnd: number): EditablePart[] => {
    const siblings = byParent.get(parentId) ?? [];
    return siblings.map((block, index) => {
      const nextStart = siblings[index + 1]?.start ?? regionEnd;
      const gap = text.slice(block.end, nextStart);
      const childBlocks = byParent.get(block.nodeId);
      if (childBlocks && childBlocks.length > 0) {
        const firstChild = childBlocks[0]!;
        const lastChild = childBlocks.at(-1)!;
        const open = text.slice(block.start, firstChild.start);
        const close = text.slice(lastChild.end, block.end);
        const children = buildList(block.nodeId, lastChild.end);
        return { nodeId: block.nodeId, type: block.type, open, children, close, text: '', gap };
      }
      return { nodeId: block.nodeId, type: block.type, open: '', children: null, close: '', text: block.text, gap };
    });
  };

  const roots = byParent.get(null) ?? [];
  const head = text.slice(0, roots[0]?.start ?? text.length);
  return { head, parts: buildList(null, text.length) };
}

const partBody = (part: EditablePart): string => {
  if (!part.children) return part.text;
  if (part.children.length === 0 && part.close === '') return part.open.replace(/(?:\r?\n)+$/, '');
  return part.open + serializeParts(part.children) + part.close;
};
const serializeParts = (parts: readonly EditablePart[]): string => parts.map((part) => partBody(part) + part.gap).join('');

interface PartLocation {
  list: EditablePart[];
  index: number;
  part: EditablePart;
}

function findPart(parts: EditablePart[], nodeId: string): PartLocation | null {
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!;
    if (part.nodeId === nodeId) return { list: parts, index, part };
    if (part.children) {
      const nested = findPart(part.children, nodeId);
      if (nested) return nested;
    }
  }
  return null;
}

function containsNodeId(part: EditablePart, targetId: string): boolean {
  if (part.nodeId === targetId) return true;
  return part.children ? part.children.some((child) => containsNodeId(child, targetId)) : false;
}

/** 현재 직렬화된 문서 안에서 `target` 파트의 본문(`[start, end)`) 오프셋을 구한다 */
function locatePartSpan(head: string, parts: readonly EditablePart[], target: EditablePart): { start: number; end: number } | null {
  let offset = head.length;
  const walk = (list: readonly EditablePart[]): { start: number; end: number } | null => {
    for (const part of list) {
      const start = offset;
      if (part === target) return { start, end: start + partBody(part).length };
      if (part.children) {
        offset += part.open.length;
        const found = walk(part.children);
        if (found) return found;
        offset += part.close.length;
      } else {
        offset += part.text.length;
      }
      offset += part.gap.length;
    }
    return null;
  };
  return walk(parts);
}

function editorErrorCodeOf(error: unknown): EditorErrorCode | null {
  return error instanceof Error && 'code' in error && typeof (error as { code: unknown }).code === 'string'
    ? ((error as { code: EditorErrorCode }).code)
    : null;
}

function applyToText(uri: Uri, text: string, operations: readonly EditOperation[]): string {
  const markdown = isMarkdown(uri);
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const between = markdown ? newline + newline : newline;
  const blocks = readTextTree(uri, text);
  let { head, parts } = buildPartTree(text, blocks);

  const locate = (nodeId: string): PartLocation => {
    const found = findPart(parts, nodeId);
    if (!found) throw changed(`읽은 뒤에 글이 바뀌어 블록을 찾지 못했습니다: ${nodeId}`);
    return found;
  };
  const siblingRange = (from: string, to: string): { list: EditablePart[]; start: number; end: number } => {
    const a = locate(from);
    const b = locate(to);
    if (a.list !== b.list) throw invalid('처음 블록과 끝 블록의 윗블록이 서로 다릅니다');
    if (a.index > b.index) throw invalid('처음 블록이 끝 블록보다 뒤에 있습니다');
    return { list: a.list, start: a.index, end: b.index };
  };
  /** 속성은 늘 맨 앞이므로 그 뒤가 문서의 처음이다 */
  const rootStartIndex = (): number => (markdown && parts[0]?.type === 'properties' ? 1 : 0);
  const leafPart = (content: string, type = 'paragraph', gap = between): EditablePart => ({
    nodeId: null,
    type,
    open: '',
    children: null,
    close: '',
    text: content.replace(/^\s*\n|\s+$/g, '').replaceAll(/\r?\n/g, newline),
    gap,
  });
  const insertAt = (list: EditablePart[], index: number, added: EditablePart[]) => {
    const isRoot = list === parts;
    const isNestedList = !isRoot && list.every((item) => item.type === 'listItem');
    const sep = isNestedList ? newline : between;
    const last = list.length === index;
    const before = list[index - 1];
    if (last && before && added.length > 0) {
      // 맨 끝에 붙이면 파일(또는 컨테이너 내부) 끝의 줄바꿈은 새 끝이 이어받는다
      added = added.map((part, at) => (at === added.length - 1 ? { ...part, gap: before.gap } : { ...part, gap: sep }));
      list[index - 1] = { ...before, gap: sep };
    } else if (!isRoot && last && added.length > 0) {
      added = added.map((part, at) => (at === added.length - 1 ? { ...part, gap: '' } : { ...part, gap: sep }));
    } else {
      added = added.map((part) => (part.gap.includes('\n') ? part : { ...part, gap: sep }));
    }
    list.splice(index, 0, ...added);
  };
  const removeRange = (list: EditablePart[], start: number, end: number): EditablePart[] => {
    const removed = list.splice(start, end - start + 1);
    // 끝을 지웠으면 파일(또는 컨테이너 내부) 끝의 줄바꿈을 지킨다
    // 목록의 마지막 항목을 지웠으면 뒤의 빈 줄을 지킨다. 없으면 다음 문단이 목록에 붙는다
    const before = list[start - 1];
    const gap = removed.at(-1)!.gap;
    if (before && (start === list.length || gap.split('\n').length > before.gap.split('\n').length)) list[start - 1] = { ...before, gap };
    return removed;
  };

  // 같은 블록에서 여러 번 바꾸면 뒤의 것부터 바꿔 「몇 번째」가 밀리지 않게 한다
  // 자식이 있는 컨테이너·상위 목록 블록이면 여는 머리글(part.open — 콜아웃 제목·토글 제목·상위 항목 줄)에서 치환한다
  const replacements = new Map<string, { at: number; find: string; replace: string }[]>();
  for (const operation of operations) {
    if (operation.op !== 'replaceText') continue;
    const { part } = locate(operation.nodeId);
    const targetText = part.children ? part.open : part.text;
    const at = nthIndex(targetText, operation.find, operation.nth);
    if (at < 0) {
      throw changed(
        part.children
          ? `그 블록 머리글에 「${operation.find}」이(가) 없습니다. 안쪽 내용은 자식 블록을 지정하세요`
          : `그 블록에 「${operation.find}」이(가) 없습니다`,
      );
    }
    replacements.set(operation.nodeId, [...(replacements.get(operation.nodeId) ?? []), { at, find: operation.find, replace: operation.replace }]);
  }
  for (const [nodeId, list] of replacements) {
    const { part } = locate(nodeId);
    let end = Infinity;
    for (const { at, find, replace } of list.sort((a, b) => b.at - a.at)) {
      if (at + find.length > end) throw invalid('바꿀 곳이 서로 겹칩니다');
      if (part.children) part.open = part.open.slice(0, at) + replace + part.open.slice(at + find.length);
      else part.text = part.text.slice(0, at) + replace + part.text.slice(at + find.length);
      end = at;
    }
  }

  for (const operation of operations) {
    switch (operation.op) {
      case 'replaceText':
        break;
      case 'insert': {
        if (operation.after === '') {
          insertAt(parts, rootStartIndex(), [leafPart(operation.content)]);
        } else {
          const target = locate(operation.after);
          const isNestedList = target.list !== parts && target.list.every((item) => item.type === 'listItem');
          const part = leafPart(operation.content, isNestedList ? 'listItem' : 'paragraph', isNestedList ? newline : between);
          // 중첩 목록 형제 뒤에 넣을 때 앞쪽 들여쓰기를 보존한다
          if (isNestedList && /^[ \t]+/.test(operation.content)) {
            part.text = operation.content.replace(/^\r?\n|\s+$/g, '').replaceAll(/\r?\n/g, newline);
          }
          insertAt(target.list, target.index + 1, [part]);
        }
        break;
      }
      case 'replace': {
        const { list, start, end } = siblingRange(operation.from, operation.to);
        const next = leafPart(operation.content);
        if (next.text === '') removeRange(list, start, end);
        // 처음 번호를 이어받아, 뒤의 할 일이 이 자리를 가리킬 수 있다
        else list.splice(start, end - start + 1, { ...next, nodeId: operation.from, gap: list[end]!.gap });
        break;
      }
      case 'delete': {
        const { list, start, end } = siblingRange(operation.from, operation.to);
        removeRange(list, start, end);
        break;
      }
      case 'move': {
        const { list: fromList, start, end } = siblingRange(operation.from, operation.to);
        if (operation.after !== '' && fromList.slice(start, end + 1).some((part) => containsNodeId(part, operation.after))) {
          throw invalid('자기 안으로는 옮길 수 없습니다');
        }
        const moved = removeRange(fromList, start, end);
        if (operation.after === '') {
          insertAt(parts, rootStartIndex(), moved);
        } else {
          const target = locate(operation.after);
          insertAt(target.list, target.index + 1, moved);
        }
        break;
      }
      case 'addFootnote': {
        if (!markdown) throw invalid('각주는 문서에만 답니다');
        const { part } = locate(operation.nodeId);
        if (part.children) throw invalid('각주는 컨테이너 안의 구체적인 본문 블록에 달아 주세요');
        const currentText = head + serializeParts(parts);
        const span = locatePartSpan(head, parts, part);
        if (!span) throw changed(`읽은 뒤에 글이 바뀌어 블록을 찾지 못했습니다: ${operation.nodeId}`);
        let nextText: string;
        try {
          nextText = requireMarkdownEngine().insertFootnote(currentText, {
            blockRange: span,
            afterText: operation.afterText,
            nth: operation.nth,
            note: operation.note,
          });
        } catch (error) {
          const code = editorErrorCodeOf(error);
          if (code === 'footnoteTargetNotFound') throw changed(`그 블록에 「${operation.afterText}」이(가) 없습니다`);
          if (code === 'footnoteInCodeBlock') throw invalid('코드 블록에는 각주를 달 수 없습니다');
          throw error;
        }
        // 엔진이 삽입한 `[^label]`과 직렬화한 `[^label]: ...` 각주 블록을 파트 트리에 정확히 반영한다
        const trimmedBeforeLen = currentText.replace(/(?:\r?\n)+$/, '').length;
        const sep = newline + newline;
        const sepIndex = nextText.indexOf(sep, trimmedBeforeLen);
        if (sepIndex < 0) {
          // 폴백: 전체 재구성
          head = '';
          parts = [leafPart(nextText, 'paragraph', '')];
          parts[0]!.text = nextText;
          break;
        }
        const refDelta = sepIndex - trimmedBeforeLen;
        part.text = nextText.slice(span.start, span.end + refDelta);
        const footnoteText = nextText.slice(sepIndex + sep.length).replace(/(?:\r?\n)+$/, '');
        insertAt(parts, parts.length, [{ nodeId: null, type: 'footnote', open: '', children: null, close: '', text: footnoteText, gap: newline }]);
        break;
      }
      case 'editTable': {
        if (!markdown) throw invalid('표 고치기는 문서에만 있습니다');
        const { part } = locate(operation.nodeId);
        if (part.type !== 'table' || part.children) throw invalid('표 블록에만 쓸 수 있습니다');
        try {
          part.text = requireMarkdownEngine().editTable(part.text, operation.changes);
        } catch (error) {
          const code = editorErrorCodeOf(error);
          if (code === 'invalidTable') throw invalid('표로 읽을 수 없는 블록입니다');
          if (code === 'invalidTableChange') throw invalid('표의 행·열 범위를 벗어났거나 적용할 수 없는 변경입니다');
          throw error;
        }
        break;
      }
      case 'setProperty': {
        if (!markdown) throw invalid('속성은 문서에만 있습니다');
        if (/[:\n#]/.test(operation.name)) throw invalid(`쓸 수 없는 속성 이름입니다: ${operation.name}`);
        const currentText = head + serializeParts(parts);
        const normalized = newline === '\r\n' ? currentText.replaceAll('\r\n', '\n') : currentText;
        let updated: string;
        try {
          updated = requireMarkdownEngine().writeFrontmatter(normalized, {
            [operation.name]: operation.value === null ? undefined : operation.value,
          });
        } catch (error) {
          if (editorErrorCodeOf(error) === 'invalidFrontmatter') throw invalid('문서 속성을 읽을 수 없어 고치지 못했습니다');
          throw error;
        }
        const restored = newline === '\r\n' ? updated.replaceAll('\n', '\r\n') : updated;
        const fmMatch = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n+|$)/.exec(restored);
        const existingIndex = parts.findIndex((part) => part.type === 'properties');
        if (!fmMatch) {
          if (existingIndex >= 0) removeRange(parts, existingIndex, existingIndex);
        } else {
          const fmRaw = fmMatch[0];
          const fmText = fmRaw.replace(/(?:\r?\n)+$/, '');
          const fmGap = fmRaw.slice(fmText.length);
          if (existingIndex >= 0) {
            parts[existingIndex] = { ...parts[existingIndex]!, text: fmText, gap: fmGap || parts[existingIndex]!.gap };
          } else {
            // 앞에 빈 줄이 남으면 속성으로 읽히지 않는다. 속성은 문서의 맨 처음에 온다
            head = '';
            parts.unshift({ nodeId: 'properties', type: 'properties', open: '', children: null, close: '', text: fmText, gap: fmGap || between });
          }
        }
        break;
      }
      case 'setDone':
        throw invalid('완료 표시는 아웃라인에만 있습니다');
    }
  }
  return head + serializeParts(parts);
}

function applyToOutline(text: string, operations: readonly EditOperation[]): string {
  const parsed = parseOutline(text);
  if (!parsed.success) throw invalid('아웃라인으로 읽을 수 없는 파일입니다');
  let tree: FlatOutlineTree = treeToFlat(parsed.document.rootNodes);
  const patch = (request: TreePatchRequest) => {
    const outcome = applyPatch(tree, [request]);
    const [result] = outcome.results;
    if (!result?.ok) throw changed(result?.error ?? '고치지 못했습니다');
    ({ tree } = outcome);
    return result;
  };
  const get = (nodeId: string) => {
    const node = tree.nodes.get(nodeId);
    if (!node) throw changed(`읽은 뒤에 글이 바뀌어 줄을 찾지 못했습니다: ${nodeId}`);
    return node;
  };
  /** from부터 to까지. 같은 부모 아래의 이웃이어야 한다 */
  const siblings = (from: string, to: string): string[] => {
    const parent = get(from).parentId;
    if (parent === null || get(to).parentId !== parent) throw invalid('처음 줄과 끝 줄의 윗줄이 서로 다릅니다');
    const { childIds } = tree.nodes.get(parent)!;
    const [start, end] = [childIds.indexOf(from), childIds.indexOf(to)];
    if (start > end) throw invalid('처음 줄이 끝 줄보다 뒤에 있습니다');
    return childIds.slice(start, end + 1);
  };
  const place = (after: string) => (after === '' ? { id: 'root', inside: true } : { id: get(after).id, inside: false });

  const positions = new Map(operations.flatMap((operation) => (operation.op === 'replaceText' ? [[operation, nthIndex(get(operation.nodeId).text, operation.find, operation.nth)] as const] : [])));
  for (const [operation, at] of [...positions].sort((a, b) => b[1] - a[1])) {
    if (at < 0) throw changed(`그 줄에 「${operation.find}」이(가) 없습니다`);
    const { text: line } = get(operation.nodeId);
    if (!line.startsWith(operation.find, at)) throw invalid('바꿀 곳이 서로 겹칩니다');
    patch({ op: 'replace', id: operation.nodeId, text: line.slice(0, at) + operation.replace + line.slice(at + operation.find.length) });
  }
  for (const operation of operations) {
    switch (operation.op) {
      case 'replaceText':
        break;
      case 'insert': {
        const { id, inside } = place(operation.after);
        patch({ op: 'insert_after', targetId: id, items: toNodeInputs(parseOutlineToNodes(operation.content)), inside });
        break;
      }
      case 'replace': {
        const ids = siblings(operation.from, operation.to);
        const nodes = parseOutlineToNodes(operation.content);
        const [first, ...rest] = nodes;
        // 한 줄을 한 줄로 바꾸면 번호와 딸린 줄을 지킨다
        if (ids.length === 1 && first && rest.length === 0 && first.children.length === 0) patch({ op: 'replace', id: ids[0]!, text: first.text });
        else {
          if (nodes.length > 0) patch({ op: 'insert_after', targetId: ids.at(-1)!, items: toNodeInputs(nodes) });
          for (const id of ids) patch({ op: 'delete', id, recursively: true });
        }
        break;
      }
      case 'move': {
        const { id, inside } = place(operation.after);
        const ids = siblings(operation.from, operation.to);
        if (ids.includes(id)) throw invalid('자기 안으로는 옮길 수 없습니다');
        patch({ op: 'move', ids, under: id, inside });
        break;
      }
      case 'delete':
        for (const id of siblings(operation.from, operation.to)) patch({ op: 'delete', id, recursively: true });
        break;
      case 'setDone':
        get(operation.nodeId);
        patch({ op: operation.done ? 'complete' : 'uncomplete', id: operation.nodeId });
        break;
      case 'addFootnote':
      case 'editTable':
      case 'setProperty':
        throw invalid('아웃라인에는 각주·표·속성이 없습니다');
    }
  }
  return serializeOutline({ ...parsed.document, rootNodes: flatToTree(tree) });
}
