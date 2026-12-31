import { ApprovalPolicy, ExecutionPolicy, type TaskRequest } from 'contracts';
import { z } from 'zod';
import { defineSetting } from '../../settings/common/settings';

/** 도구 실행 자율권: 기본값은 전부 자율 실행. 새 문서, 복사, 옮기기는 바로 하고, 마음에 안 들면 「변경 사항」에서 그것만 되돌린다 */
export const ExecutionPolicySetting = defineSetting<ExecutionPolicy>({
  key: 'agent.executionPolicy',
  title: '도구 실행 방식',
  schema: ExecutionPolicy,
  initial: 'auto',
});

/** 결과물 반영 승인: 기본값은 모든 변경 검토 후 승인 */
export const ApprovalPolicySetting = defineSetting<ApprovalPolicy>({
  key: 'agent.approvalPolicy',
  title: '결과물 반영 승인',
  schema: ApprovalPolicy,
  initial: 'review',
});

/** 즉시 삭제가 일어날 때(또는 수동 실행 모드일 때) 휴지통 확인 여부 */
export const ConfirmTrashSetting = defineSetting({
  key: 'agent.confirmTrash',
  title: '휴지통 삭제 전 확인',
  schema: z.boolean(),
  initial: true,
});

/** 맡긴 범위 밖 파일을 바꿀 때 확인 여부 */
export const ConfirmOutsideScopeSetting = defineSetting({
  key: 'agent.confirmOutsideScope',
  title: '범위 밖 파일 변경 전 확인',
  schema: z.boolean(),
  initial: true,
});

/** 이 요청에서 도구를 자율 실행할지 여부 */
export const executionOf = ({ permission, execution }: Pick<TaskRequest, 'permission' | 'execution'>): ExecutionPolicy =>
  permission === 'read_only' ? 'auto' : (execution ?? (permission === 'allow_edits' ? 'auto' : 'ask'));

/** 이 요청의 결과물을 승인 대기에 둘지 바로 확정할지 여부 */
export const approvalOf = ({ permission, approval }: Pick<TaskRequest, 'permission' | 'approval'>): ApprovalPolicy =>
  permission === 'read_only' ? 'review' : (approval ?? (permission === 'allow_edits' ? 'immediate' : 'review'));
