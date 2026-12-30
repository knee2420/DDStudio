import { blockWithoutView } from '../../../common/blockSpec';
import type { Contribution } from '../../../common/DocumentEditor';
import { tiptapExtension } from '../../../common/tiptapExtension';
import { StoredSyncedBlock, StoredSyncedSource, SyncedBlockCommands, syncedBlockConfig, syncedSourceConfig } from './SyncedBlock';

/** 동기화 블록 */
export const syncedBlock: Contribution = {
  name: 'syncedBlock',
  syntax: [
    {
      name: 'syncedSource',
      title: '동기화 원본',
      kind: 'block',
      block: { holdsBlocks: true },
      summary: '다른 문서에서도 함께 보고 고칠 수 있도록 블록을 감싸는 원본 틀입니다.',
      example: ':::syncedSource {#s1}\n\n내용\n\n:::',
      attributes: { id: { required: true, note: '`#번호`로 적는다' } },
      capabilities: [
        { menu: 'selection', label: '안쪽 블록 툴바 사용', status: 'saved', note: '원본 틀 안의 각 블록에서 SelectionMenu가 뜸' },
        { menu: 'block', label: '원본 틀 벗기기 · 복제 · 삭제', prop: 'sourceId', markdown: '{#s1}', status: 'saved', note: '원본 틀 해제 시 안쪽 블록만 그대로 남음' },
      ],
    },
    {
      name: 'syncedBlock',
      title: '동기화 블록',
      kind: 'block',
      summary: '다른 문서의 동기화 원본(#번호)을 불러와 같은 자리에서 함께 수정합니다.',
      example: ':::syncedBlock {target="문서" block="s1"} :::',
      attributes: { target: { required: true }, block: { required: true, note: '원본의 번호' } },
      refers: { to: 'document', by: 'target' },
      capabilities: [
        { menu: 'selection', label: '별도 선택 툴바 없음', status: 'saved', note: '원본 문서의 내용을 실시간 동기화해 표시' },
        { menu: 'block', label: '복제 · 삭제 · 마커 달기', status: 'saved', note: '동기화 블록 단위 조작 반영' },
      ],
    },
  ],
  blocks: { syncedSource: blockWithoutView(syncedSourceConfig), syncedBlock: blockWithoutView(syncedBlockConfig) },
  extensions: [tiptapExtension(SyncedBlockCommands)],
  storage: [StoredSyncedSource, StoredSyncedBlock],
  storageRules: {
    read: { syncedSource: ({ attrs, content }, to) => [{ type: 'syncedSource', props: { sourceId: attrs?.id }, children: to.blocks(content) }] },
    write: { syncedSource: ({ props, children }, to) => ({ type: 'syncedSource', attrs: { id: props?.sourceId }, content: to.blocks(children) }) },
  },
};
