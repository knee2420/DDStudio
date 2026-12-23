import type { TreePatchRequest } from '../../src/index';
import { b, edit, featurePage, outlineOf, shape, caretText } from '../outlineDemo';

const PLAN: TreePatchRequest[] = [
  { op: 'replace', id: '초안', text: '초안 쓰기' },
  { op: 'insert_after', targetId: '초안', inside: true, items: [{ text: '목차' }, { text: '서론' }] },
  { op: 'move', ids: ['검토'], under: '초안', inside: false },
];

export default featurePage({
  order: 9,
  title: '에이전트가 고치기',
  does: '에이전트나 앱이 불릿의 id로 고칠 곳을 짚어 한꺼번에 고칩니다. 사람은 한 번에 되돌릴 수 있습니다.',
  cannot: '에이전트에게 이 도구를 쥐여 주는 일, 고치기 전에 허락을 받는 일은 agent-runtime과 앱이 합니다.',
  ours: 'store.applyPatch · batch',
  original: 'Gaeddong Outliner의 applyPatch',
  document: () => outlineOf('글쓰기', b('주제'), b('초안'), b('퇴고'), b('검토')),
  actions: [{ label: '세 군데 고치기', run: ({ store }) => void store.getState().applyPatch(PLAN) }],
  checks: [
    {
      title: '여러 곳을 고쳐도 한 번에 되돌린다',
      steps: '바꾸기, 넣기, 옮기기를 한꺼번에 부르고 되돌린다.',
      async run(t) {
        await t.code('세 군데 고치기', () => t.demo.store.getState().applyPatch(PLAN));
        await t.expect('화면과 파일이 함께 바뀐다', () => shape(t), (s) => s === '주제 초안 쓰기(목차 서론) 검토 퇴고');
        await t.code('되돌리기', () => t.demo.store.getState().undo());
        await t.expect('셋 다 되돌아간다', () => shape(t), (s) => s === '주제 초안 퇴고 검토');
      },
    },
    {
      title: '사람이 쓰는 중에도 방해하지 않는다',
      steps: '「주제」를 쓰는 동안 다른 불릿이 고쳐진다.',
      async run(t) {
        await edit(t, '주제', 1);
        await t.code('세 군데 고치기', () => t.demo.store.getState().applyPatch(PLAN));
        await t.expect('캐럿이 제자리에 있다', caretText, (s) => s === '주|제');
        await t.type('요');
        await t.expect('이어서 쓸 수 있다', () => shape(t), (s) => s.startsWith('주요제 초안 쓰기'));
      },
    },
    {
      title: '할 수 없는 일은 까닭을 돌려준다',
      steps: '없는 id를 고치라고 부른다. 하위가 있는 불릿을 그냥 지우라고도 불러 본다.',
      async run(t) {
        const apply = (request: TreePatchRequest) => t.demo.store.getState().applyPatch([request])[0];
        await t.expect('없는 불릿', () => apply({ op: 'replace', id: '없음', text: 'x' }), (result) => !result.ok);
        await t.expect('아무것도 바뀌지 않는다', () => shape(t), (s) => s === '주제 초안 퇴고 검토');
        await t.code('「초안」에 하위 넣기', () => apply(PLAN[1]));
        await t.expect('하위까지 지우겠다고 하지 않으면 지우지 않는다', () => apply({ op: 'delete', id: '초안' }), (result) => !result.ok);
        await t.expect('하위까지 지우라고 하면 지운다', () => apply({ op: 'delete', id: '초안', recursively: true }), (result) => result.ok);
      },
    },
  ],
});
