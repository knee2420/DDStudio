import { Button } from 'design-kit/core/inputs/button';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { AppError, isAppError } from '../../../../platform/ipc/common/appError';
import { OpenAgentSettings } from '../../agentSettings/common/agentSettings';

/** 모델에게 묻다 난 실패. 연결이 없으면 고르러 간다 */
export function Failure({ error }: { error: unknown }) {
  const commands = useService(ICommandService);
  const { message, hint } = AppError.from(error);
  return (
    <>
      {message}
      {hint && <small> {hint}</small>}
      {isAppError(error, 'needs_login') && <Button size="xs" variant="outline" onClick={() => commands.run(OpenAgentSettings)}>에이전트 설정</Button>}
    </>
  );
}
