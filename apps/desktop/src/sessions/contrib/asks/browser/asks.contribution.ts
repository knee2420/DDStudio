import './asks.css';
import { registerAction } from '../../../../platform/actions/common/actions';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { registerChatTray } from '../../../browser/chatExtensions';
import { AnswerApproval, AnswerQuestion, IAskService } from '../../../services/asks/common/asks';
import { AskCard } from './askCard';

/** 대화 화면을 열지 않아도 물음은 받아 둔다 */
class AskListener {
  constructor(readonly asks: IAskService) {}
}
windowContributions.register('askListener', AskListener, [IAskService]);

registerChatTray({ id: 'asks', order: 9, component: AskCard });
registerAction(AnswerApproval, { title: '허락하거나 거절하기', palette: false }, (accessor, { answer }) => accessor.get(IAskService).answer(answer));
registerAction(AnswerQuestion, { title: '물음에 답하기', palette: false }, (accessor, { answer }) => accessor.get(IAskService).answer(answer));
