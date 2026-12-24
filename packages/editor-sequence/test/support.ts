import { createEmptyOutline, createOutlineEditorStore, createOutlineModel, ROOT_ID, type OutlineNode } from 'editor-outline';
import { createVersionControl } from 'version-control';
import type { NewNode, Review, ReviewPort, SequenceNode, SequencePort } from '../src/index';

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
    decide(ids, decision) {
      const session = start();
      session.decide(PATH, ids === 'all' ? ids : ids.map((id) => `node:${id}`), decision);
      const [operation] = session.operations();
      return {
        ids: [...(session.getState().decisions.get(PATH)?.keys() ?? [])].map((id) => id.slice(5)),
        nodes: operation?.type === 'write' ? (JSON.parse(operation.content as string) as { rootNodes: SequenceNode[] }).rootNodes : after,
      };
    },
  };
};
