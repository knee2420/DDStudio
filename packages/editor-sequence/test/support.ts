import { createEmptyOutline, createOutlineEditorStore, createOutlineModel, ROOT_ID, type OutlineNode } from 'editor-outline';
import { createVersionControl } from 'version-control';
import { toLibraryFile, type LibraryFile, type NewNode, type Review, type ReviewPort, type SequenceNode, type SequencePort } from '../src/index';

/** 앱이 하는 것처럼 editor-outline에 잇는다 */
export function openSequence(lanes: string[], steps: NewNode[]) {
  const model = createOutlineModel(createEmptyOutline());
  const store = createOutlineEditorStore(model);
  const editor = () => store.getState();
  editor().applyPatch([
    { op: 'insert_after', targetId: ROOT_ID, inside: true, items: [{ text: '세로줄', children: lanes.map((text) => ({ text })) }, { text: '순서', children: steps }] },
  ]);
  const port: SequencePort = {
    getRoots: model.getRoots,
    subscribe: model.subscribe,
    apply: (requests) => editor().applyPatch(requests).flatMap((result) => (result.ok ? (result.createdIds ?? []) : [])),
    batch: (change) => void editor().batch(change),
    undo: () => void editor().undo(),
    redo: () => void editor().redo(),
  };
  const write = (nodes: OutlineNode[]): string[] => nodes.flatMap(({ text, children }) => [text, ...write(children).map((line) => `  ${line}`)]);
  return {
    port,
    /** 아웃라인에 보이는 그대로 */
    outline: (index: number) => write(model.getRoots().slice(index, index + 1)),
    lanes: () => write(model.getRoots()[0]!.children),
    steps: () => write(model.getRoots()[1]!.children),
  };
}

const versionControl = createVersionControl();
const PATH = 'sequence.outline';

/** 앱이 하는 것처럼 version-control에 잇는다 (apps/toolbox/src/review.ts) */
export const compare: ReviewPort['compare'] = (before, after) => {
  const pack = (rootNodes: SequenceNode[]) => [{ path: PATH, content: JSON.stringify({ rootNodes }) }];
  const start = () => versionControl.review(pack(before), pack(after));
  return {
    changes: (start().getState().files[0]?.changes ?? []).map(({ id, kind }) => ({ id: id.slice(5), kind: kind as Review['changes'][number]['kind'] })),
    undo(ids) {
      const session = start();
      session.decide(PATH, ids === 'all' ? ids : ids.map((id) => `node:${id}`), 'rejected');
      const [operation] = session.operations();
      return operation?.type === 'write' ? (JSON.parse(operation.content as string) as { rootNodes: SequenceNode[] }).rootNodes : after;
    },
  };
};

/** 다른 그림이 부를 수 있는 파일. uses가 없으면 부르는 법을 적지 않는다 */
export function libraryFile(id: string, name: string, steps: NewNode[], uses?: { give: string; take: string }, lanes = ['사람', '화면']): LibraryFile {
  const { port } = openSequence(lanes, steps);
  const children = uses && [{ text: `주는 것 : ${uses.give}` }, { text: `받는 것 : ${uses.take}` }];
  if (children) port.apply([{ op: 'insert_after', targetId: port.getRoots()[1]!.id, items: [{ text: '부르는 법', children }] }]);
  return toLibraryFile({ id, name, folder: '공통', roots: port.getRoots() });
}
