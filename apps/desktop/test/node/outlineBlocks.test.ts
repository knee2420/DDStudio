import { OUTLINE_FORMAT_VERSION, createOutlineEditorStore, createOutlineModel, serializeOutline, type OutlineDocument } from 'editor-outline';
import { describe, expect, it, vi } from 'vitest';
import { createOutlineBlockPicker } from '../../src/editor/browser/editors/outlineBlocks';
import { requireOnlyInside, touchesAt } from '../../src/editor/common/agent/editGuard';

const docState: OutlineDocument = {
  version: OUTLINE_FORMAT_VERSION,
  id: 'doc',
  title: '테스트',
  createdAt: 0,
  updatedAt: 0,
  rootNodes: [
    { id: 'n1', text: '개요', children: [{ id: 'n1a', text: '세부', children: [] }] },
    { id: 'n2', text: 'Sticky Note', children: [] },
    { id: 'n3', text: '', children: [] },
    { id: 'n4', text: '밖의 항목', children: [] },
  ],
};

function setup() {
  const model = createOutlineModel(docState);
  const store = createOutlineEditorStore(model);
  const picker = createOutlineBlockPicker(model, store, () => () => {});
  return { model, store, picker };
}

describe('createOutlineBlockPicker', () => {
  it('고른 불릿을 문서 순서대로 읽고 단일 불릿은 node 앵커를 만든다', () => {
    const { store, picker } = setup();
    const listener = vi.fn();
    const stop = picker.watch(listener);

    store.getState().selectNodes(['n1a', 'n1']);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(picker.picked()).toEqual(['n1', 'n1a']);

    const runs = picker.read(picker.picked());
    expect(runs).toHaveLength(1);
    expect(runs[0]!.ids).toEqual(['n1', 'n1a']);
    expect(runs[0]!.anchor).toEqual({ kind: 'node', nodeId: 'n1', range: null });
    expect(runs[0]!.markdown).toContain('- 개요');
    expect(runs[0]!.markdown).toContain('  - 세부');

    picker.clear();
    expect(picker.picked()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('연속한 형제 불릿(빈 불릿 포함)은 하나로 묶고 그 안만 수정 허용한다', () => {
    const { store, picker } = setup();
    store.getState().selectNodes(['n2', 'n3']);
    const runs = picker.read(picker.picked());
    expect(runs).toHaveLength(1);
    expect(runs[0]!.ids).toEqual(['n2', 'n3']);
    expect(runs[0]!.text).toBe('Sticky Note');
    expect(runs[0]!.anchor?.kind).toBe('quote');

    const raw = serializeOutline(docState);
    const target = { uri: 'librarybox.outline', sourceId: null, snapshotId: null, label: '', anchor: runs[0]!.anchor! };
    expect(touchesAt('librarybox.outline', raw, target).map((t) => t.nodeId)).toEqual(['n2', 'n3']);

    const editedInside = serializeOutline({
      ...docState,
      rootNodes: docState.rootNodes.map((n) =>
        n.id === 'n2' ? { ...n, text: 'Modified Note' } : n.id === 'n3' ? { ...n, text: 'Filled' } : n,
      ),
    });
    expect(() => requireOnlyInside('librarybox.outline', raw, raw, editedInside, [target])).not.toThrow();

    const editedOutside = serializeOutline({
      ...docState,
      rootNodes: docState.rootNodes.map((n) => (n.id === 'n4' ? { ...n, text: 'Unauthorized' } : n)),
    });
    expect(() => requireOnlyInside('librarybox.outline', raw, raw, editedOutside, [target])).toThrow('고르지 않은 자리');
  });

  it('떨어진 불릿을 고르면 서로 다른 run으로 나눈다', () => {
    const { store, picker } = setup();
    store.getState().selectNodes(['n1', 'n4']);
    const runs = picker.read(picker.picked());
    expect(runs).toHaveLength(2);
    expect(runs[0]!.anchor).toEqual({ kind: 'node', nodeId: 'n1', range: null });
    expect(runs[1]!.anchor).toEqual({ kind: 'node', nodeId: 'n4', range: null });
  });
});
