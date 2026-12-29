import { templateOf } from 'template-engine';
import { Disposable } from '../../../../base/common/lifecycle';
import { baseName } from '../../../../base/common/path';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { ITemplatesService, registerTemplateFollowUp } from '../../../../workbench/contrib/templates/common/templates';
import { ShowChat } from '../../chat/common/chat';
import { IChatService } from '../../chat/common/chatService';
import { notifyProofChecksChanged, registerDynamicProofCheck } from '../../proofing/common/checks';

registerTemplateFollowUp({
  id: 'agent',
  label: '만들고 에이전트에게 채우게 하기',
  feature: 'ai.composer',
  run(accessor, { title, uris }) {
    accessor.get(ICommandService).run(ShowChat);
    accessor.get(IChatService).send(`「${title}」 틀로 만든 ${uris.map((uri) => `「${uri}」`).join(', ')}의 빈 곳을 채워 줘. 먼저 template.guide로 지침과 기준을 보고, 다 채운 뒤 기준마다 됐는지 견줘 줘. 모르는 것은 지어내지 말고 물어봐.`.replace('「' + uris[0] + '」', `「${baseName(uris[0]!)}」(${uris[0]})`));
  },
});

registerDynamicProofCheck((accessor, _uri, text) => {
  const stamp = templateOf(text);
  if (!stamp) return null;
  const tpl = accessor.get(ITemplatesService).find(stamp.id);
  if (!tpl || tpl.criteria.length === 0) return null;
  return {
    id: `template:${tpl.id}`,
    title: `틀 기준 (${tpl.title})`,
    detail: `「${tpl.title}」 틀의 완료 기준 ${tpl.criteria.length}개에 빠지거나 어긋난 곳을 살핍니다.`,
    order: 0,
    criteria: `이 문서는 「${tpl.title}」 틀로 작성되었습니다. 아래 완료 기준을 충족하지 못하거나 누락·모호한 부분을 찾으세요:\n${tpl.criteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
  };
});

class TemplateProofWatcher extends Disposable {
  constructor(templates: ITemplatesService) {
    super();
    this.register(templates.kits.onDidChange(() => notifyProofChecksChanged()));
  }
}
windowContributions.register('templateProofWatcher', TemplateProofWatcher, [ITemplatesService]);
