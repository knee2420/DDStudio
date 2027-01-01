import { Anchor, FileMark, Link, Mark, MarkId, MarkSetId, Target, type MarkLabel, type SourceId } from 'contracts';
import { z } from 'zod';
import { defineCommand } from '../../../../platform/commands/common/commands';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

/** 사람이 짚은 것을 남긴다. 벌은 본체가 「내 마킹」으로 정한다 */
export const SaveMarks = defineRequest(
  'workbench.marks.save',
  { target: Target, add: z.array(z.object({ labelId: z.string(), anchor: Anchor, quote: z.string().min(1), reason: z.string().default('') })), remove: z.array(MarkId).default([]) },
  { marks: z.array(Mark) },
  // 있던 마킹은 요금제가 내려가도 보고 지울 수 있다
  { feature: ({ add }) => (add.length > 0 ? 'marks' : null) },
);
export const SaveLinks = defineRequest('workbench.links.save', { links: z.array(Link), remove: z.array(z.string()) });
/** 파일 목록에 붙일 것. 저장하지 않고 남겨 둔 마킹에서 다시 만든다 */
export const ListFileMarks = defineRequest('workbench.files.marks', {}, { marks: z.array(FileMark) });

/** 보기만 바뀐다. 에이전트가 쓰는 벌은 그대로다 */
export const SwitchMarkSets = defineCommand<{ sourceId: SourceId; markSetIds: MarkSetId[] }>('marks.switchSet');
export const AddMark = defineCommand<{ labelId: string } | void>('marks.add');
export const RemoveMark = defineCommand<{ markId: MarkId }>('marks.remove');

/** 사람의 이름표. 요청마다 정하는 에이전트의 것과 달리 늘 같다 */
export const MY_LABELS: readonly MarkLabel[] = [
  { id: 'important', name: '중요', meaning: '눈여겨볼 곳', shape: 'highlight', tone: 'warning', fields: [] },
  { id: 'quote', name: '인용', meaning: '글에 옮길 말', shape: 'underline', tone: 'info', fields: [] },
  { id: 'question', name: '의문', meaning: '확인해 볼 곳', shape: 'box', tone: 'danger', fields: [] },
];
export const MY_REQUEST = '내 마킹';
