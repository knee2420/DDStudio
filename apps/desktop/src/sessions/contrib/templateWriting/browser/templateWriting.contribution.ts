import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { registerTemplateFollowUp } from '../../../../workbench/contrib/templates/common/templates';
import { ShowChat } from '../../chat/common/chat';
import { IChatService } from '../../chat/common/chatService';

registerTemplateFollowUp({
  id: 'agent',
  label: '만들고 에이전트에게 채우게 하기',
  feature: 'ai.composer',
  run(accessor, { title, uris }) {
    accessor.get(ICommandService).run(ShowChat);
    accessor.get(IChatService).send(`「${title}」 틀로 만든 ${uris.map((uri) => `「${uri}」`).join(', ')}의 빈 곳을 채워 줘. 먼저 template.guide로 지침과 기준을 보고, 다 채운 뒤 기준마다 됐는지 견줘 줘. 모르는 것은 지어내지 말고 물어봐.`.replace('「' + uris[0] + '」', `「${baseName(uris[0]!)}」(${uris[0]})`));
  },
});
