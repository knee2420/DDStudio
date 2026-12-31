import { useMemo } from 'react';
import { findNode, getTopmostNodeIds, parseOutlineToNodes, toOutlineText, type NodeId, type OutlineNode, type OutlineNodeType } from '../core';
import type { DroppedItem } from '../session';
import { useOutline } from './context';
import { filesIn, hasFiles } from './dom';
import type { MessageKey } from './messages';

/** "종류 바꾸기"에서 고를 수 있는 것. 보드는 종류가 아니라 보기 방식이지만 같은 자리에서 고른다. */
export type TurnInto = OutlineNodeType | 'board';

export const TURN_INTO: ReadonlyArray<{ value: TurnInto; label: MessageKey }> = [
  { value: 'bullet', label: 'typeBullet' },
  { value: 'h1', label: 'typeH1' },
  { value: 'h2', label: 'typeH2' },
  { value: 'h3', label: 'typeH3' },
  { value: 'paragraph', label: 'typeParagraph' },
  { value: 'todo', label: 'typeTodo' },
  { value: 'choice', label: 'typeChoice' },
  { value: 'quote', label: 'typeQuote' },
  { value: 'code', label: 'typeCode' },
  { value: 'divider', label: 'typeDivider' },
  { value: 'board', label: 'viewBoard' },
];

/** 이 편집기끼리 주고받는 클립보드 형식. 글자로는 잃어버리는 종류·접힘까지 담는다. */
export const CLIPBOARD_TYPE = 'application/x-dd-outline+json';

/** 메뉴, 선택 막대, 단축키, 보드가 함께 쓰는 조작 */
export function useActions() {
  const { store, host, t, confirm } = useOutline();

  return useMemo(() => {
    const report = host.onError ?? ((error: unknown) => console.error(error));
    const attempt = async <T,>(work: () => T | Promise<T>, fallback: T): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        report(error);
        return fallback;
      }
    };
    const nodesOf = (ids: NodeId[]): OutlineNode[] => {
      const roots = store.getState().getRoots();
      return getTopmostNodeIds(roots, ids).map((id) => findNode(roots, id)!);
    };
    const insert = async (targetId: NodeId | null, read: () => DroppedItem[] | Promise<DroppedItem[]>) => {
      const items = await attempt(read, []);
      if (items.length > 0) store.getState().insertDropped(targetId, items);
    };
    const importFiles = (targetId: NodeId | null, files: File[]) =>
      insert(targetId, async () => (await host.files!.importFiles(files)).map((fileTarget) => ({ fileTarget })));

    return {
      /** 하위까지 사라지거나 여러 개를 한꺼번에 지울 때는 한 번 묻는다. */
      async remove(ids: NodeId[]): Promise<boolean> {
        const nodes = nodesOf(ids);
        if (nodes.length === 0) return false;
        if (nodes.length > 1 || nodes[0].children.length > 0) {
          const message = nodes.length > 1 ? t('deleteMany', { count: nodes.length }) : t('deleteOne');
          if (!(await confirm(message))) return false;
        }
        return store.getState().deleteNodes(nodes.map((node) => node.id));
      },
      turnInto(ids: NodeId[], option: TurnInto) {
        if (option === 'board') store.getState().setNodesViewMode(ids, 'board');
        else store.getState().setNodesType(ids, option);
      },
      foldAll(ids: NodeId[], isFolded: boolean) {
        store.getState().batch((state) => ids.forEach((id) => state.setFoldDeep(id, isFolded)));
      },
      exportNodes(ids: NodeId[]) {
        const nodes = nodesOf(ids);
        if (nodes.length === 0) return;
        const name = nodes[0].text.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) || 'outline';
        void attempt(() => host.exportText?.(`${name}.md`, toOutlineText(nodes)), undefined);
      },
      copyLink: (id: NodeId) => void attempt(() => host.copyNodeLink?.(id), undefined),

      /** copy·cut 이벤트에 고른 불릿을 담는다. */
      writeClipboard(ids: NodeId[], data: DataTransfer) {
        const nodes = nodesOf(ids);
        data.setData('text/plain', toOutlineText(nodes));
        data.setData(CLIPBOARD_TYPE, JSON.stringify(nodes));
      },
      /** 끄는 불릿의 글. 하위까지 담긴 것은 받을 줄 아는 곳만 읽는다 */
      writeDrag(ids: NodeId[], text: string, data: DataTransfer) {
        data.setData('text/plain', text);
        data.setData('text/markdown', toOutlineText(nodesOf(ids)));
        host.writeDrag?.(ids, data);
      },
      /** 클립보드 이벤트가 없는 단축키(Ctrl+Shift+C)용. 글자로만 복사한다. */
      copyText: (ids: NodeId[]) =>
        attempt(async () => (await navigator.clipboard.writeText(toOutlineText(nodesOf(ids))), true), false),
      readNodes: (data: DataTransfer): OutlineNode[] =>
        parseOutlineToNodes(data.getData(CLIPBOARD_TYPE) || data.getData('text/plain')),

      canAttach: host.files !== undefined,
      pickFile: (id: NodeId) =>
        void insert(id, async () => {
          const fileTarget = await host.files!.pick();
          return fileTarget ? [{ fileTarget }] : [];
        }),
      /** 파일이 들어 있으면 붙이고 true 를 돌려준다. */
      pasteFiles(targetId: NodeId, data: DataTransfer): boolean {
        const files = host.files ? filesIn(data) : [];
        if (files.length > 0) void importFiles(targetId, files);
        return files.length > 0;
      },
      acceptsDrop: (data: DataTransfer): boolean =>
        host.drops?.accepts(data.types) === true || (host.files !== undefined && hasFiles(data)),
      dropOn(targetId: NodeId | null, data: DataTransfer) {
        if (host.drops?.accepts(data.types)) void insert(targetId, () => host.drops!.read(data));
        else void importFiles(targetId, filesIn(data));
      },
    };
  }, [store, host, t, confirm]);
}
