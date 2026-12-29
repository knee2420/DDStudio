import type { EditOperation, Uri } from 'contracts';
import { applyPatch, flatToTree, parseOutline, parseOutlineToNodes, serializeOutline, toNodeInputs, treeToFlat, type FlatOutlineTree, type TreePatchRequest } from 'editor-outline';
import { AppError } from '../../platform/ipc/common/appError';
import { splitText, type TextBlock } from './documentText';
import { isMarkdown, isOutline } from './editorRegistry';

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

/** 글 한 덩이와 그 뒤의 빈 줄. 옮기거나 지울 때 함께 간다 */
interface Part {
  nodeId: string | null;
  text: string;
  gap: string;
}

function applyToText(uri: Uri, text: string, operations: readonly EditOperation[]): string {
  const markdown = isMarkdown(uri);
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const between = markdown ? newline + newline : newline;
  const blocks = splitText(uri, text);
  const head = text.slice(0, blocks[0]?.start ?? text.length);
  let parts: Part[] = blocks.map((block: TextBlock, index) => ({ nodeId: block.nodeId, text: block.text, gap: text.slice(block.end, blocks[index + 1]?.start ?? text.length) }));

  const indexOf = (nodeId: string): number => {
    const index = parts.findIndex((part) => part.nodeId === nodeId);
    if (index < 0) throw changed(`읽은 뒤에 글이 바뀌어 블록을 찾지 못했습니다: ${nodeId}`);
    return index;
  };
  const range = (from: string, to: string): [number, number] => {
    const [start, end] = [indexOf(from), indexOf(to)];
    if (start > end) throw invalid('처음 블록이 끝 블록보다 뒤에 있습니다');
    return [start, end];
  };
  /** 속성은 늘 맨 앞이므로 그 뒤가 문서의 처음이다 */
  const indexAfter = (nodeId: string): number => (nodeId === '' ? (markdown && text.startsWith('---') && blocks[0]?.type === 'properties' && parts[0]?.nodeId === blocks[0].nodeId ? 1 : 0) : indexOf(nodeId) + 1);
  const contentPart = (content: string): Part => ({ nodeId: null, text: content.replace(/^\s*\n|\s+$/g, '').replaceAll(/\r?\n/g, newline), gap: between });
  const insertAt = (index: number, added: Part[]) => {
    const last = parts.length === index;
    const before = parts[index - 1];
    if (last && before && added.length > 0) {
      // 맨 끝에 붙이면 파일 끝의 줄바꿈은 새 끝이 이어받는다
      added = added.map((part, at) => (at === added.length - 1 ? { ...part, gap: before.gap } : part));
      parts[index - 1] = { ...before, gap: between };
    } else added = added.map((part) => (part.gap.includes('\n') ? part : { ...part, gap: between }));
    parts.splice(index, 0, ...added);
  };
  const removeRange = (start: number, end: number): Part[] => {
    const removed = parts.splice(start, end - start + 1);
    // 끝을 지웠으면 파일 끝의 줄바꿈을 지킨다
    if (start === parts.length && start > 0) parts[start - 1] = { ...parts[start - 1]!, gap: removed.at(-1)!.gap };
    return removed;
  };

  // 같은 블록에서 여러 번 바꾸면 뒤의 것부터 바꿔 「몇 번째」가 밀리지 않게 한다
  const replacements = new Map<string, { at: number; find: string; replace: string }[]>();
  for (const operation of operations) {
    if (operation.op !== 'replaceText') continue;
    const block = parts[indexOf(operation.nodeId)]!;
    const at = nthIndex(block.text, operation.find, operation.nth);
    if (at < 0) throw changed(`그 블록에 「${operation.find}」이(가) 없습니다`);
    replacements.set(operation.nodeId, [...(replacements.get(operation.nodeId) ?? []), { at, find: operation.find, replace: operation.replace }]);
  }
  for (const [nodeId, list] of replacements) {
    const part = parts[indexOf(nodeId)]!;
    let end = Infinity;
    for (const { at, find, replace } of list.sort((a, b) => b.at - a.at)) {
      if (at + find.length > end) throw invalid('바꿀 곳이 서로 겹칩니다');
      part.text = part.text.slice(0, at) + replace + part.text.slice(at + find.length);
      end = at;
    }
  }

  let notes = 0;
  for (const operation of operations) {
    switch (operation.op) {
      case 'replaceText':
        break;
      case 'insert':
        insertAt(indexAfter(operation.after), [contentPart(operation.content)]);
        break;
      case 'replace': {
        const [start, end] = range(operation.from, operation.to);
        const next = contentPart(operation.content);
        if (next.text === '') removeRange(start, end);
        // 처음 번호를 이어받아, 뒤의 할 일이 이 자리를 가리킬 수 있다
        else parts.splice(start, end - start + 1, { ...next, nodeId: operation.from, gap: parts[end]!.gap });
        break;
      }
      case 'delete':
        removeRange(...range(operation.from, operation.to));
        break;
      case 'move': {
        const [start, end] = range(operation.from, operation.to);
        if (parts.slice(start, end + 1).some((part) => part.nodeId === operation.after)) throw invalid('자기 안으로는 옮길 수 없습니다');
        const moved = removeRange(start, end);
        insertAt(indexAfter(operation.after), moved);
        break;
      }
      case 'addFootnote': {
        if (!markdown) throw invalid('각주는 문서에만 답니다');
        const part = parts[indexOf(operation.nodeId)]!;
        const at = nthIndex(part.text, operation.afterText, operation.nth);
        if (at < 0) throw changed(`그 블록에 「${operation.afterText}」이(가) 없습니다`);
        const used = new Set([...text.matchAll(/\[\^([^\]]+)\]/g)].map((match) => match[1]));
        do notes += 1;
        while (used.has(String(notes)));
        const end = at + operation.afterText.length;
        part.text = `${part.text.slice(0, end)}[^${notes}]${part.text.slice(end)}`;
        // 여러 줄이면 이어지는 줄을 들여 한 각주로 읽히게 한다
        insertAt(parts.length, [{ nodeId: null, text: `[^${notes}]: ${operation.note.trim().replaceAll(/\s*\r?\n\s*/g, `${newline}    `)}`, gap: newline }]);
        break;
      }
      case 'setProperty':
        if (!markdown) throw invalid('속성은 문서에만 있습니다');
        parts = setProperty(parts, blocks[0]?.type === 'properties' ? blocks[0].nodeId : null, operation.name, operation.value, newline);
        break;
      case 'setDone':
        throw invalid('완료 표시는 아웃라인에만 있습니다');
    }
  }
  return head + parts.map((part) => part.text + part.gap).join('');
}

const PLAIN_VALUE = /^[^\s"'#&*!|>%@`{}[\],?:-][^#:\n]*$/;
function setProperty(parts: Part[], nodeId: string | null, name: string, value: string, newline: string): Part[] {
  if (/[:\n#]/.test(name)) throw invalid(`쓸 수 없는 속성 이름입니다: ${name}`);
  const line = `${name}: ${value === '' || PLAIN_VALUE.test(value) ? value : JSON.stringify(value)}`;
  const index = parts.findIndex((part) => part.nodeId !== null && (part.nodeId === nodeId || part.nodeId === 'properties'));
  if (index < 0) return [{ nodeId: 'properties', text: ['---', line, '---'].join(newline), gap: newline + newline }, ...parts];
  const lines = parts[index]!.text.split(/\r?\n/);
  const at = lines.findIndex((existing) => existing.startsWith(`${name}:`));
  if (at < 0) lines.splice(-1, 0, line);
  else {
    // 여러 줄로 적힌 값이면 딸린 줄도 함께 바꾼다
    let end = at + 1;
    while (end < lines.length - 1 && /^(\s|-\s)/.test(lines[end]!)) end += 1;
    lines.splice(at, end - at, line);
  }
  return parts.map((part, position) => (position === index ? { ...part, text: lines.join(newline) } : part));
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
      case 'setProperty':
        throw invalid('아웃라인에는 각주와 속성이 없습니다');
    }
  }
  return serializeOutline({ ...parsed.document, rootNodes: flatToTree(tree) });
}

