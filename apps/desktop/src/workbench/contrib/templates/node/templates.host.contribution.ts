import { createDocuments, findTemplate, isOutdated, readKits, templateOf } from 'template-engine';
import { Uri } from 'contracts';
import { z } from 'zod';
import { Disposable } from '../../../../base/common/lifecycle';
import { baseName, joinPath, parentOf } from '../../../../base/common/path';
import { registerAgentTool } from '../../../../platform/agentTasks/common/agentTool';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { ILogService } from '../../../../platform/log/common/log';
import { CreateFromTemplate, ListTemplates } from '../common/templates';

// 맨 위 templates 폴더를 앱에 함께 묶는다
const ROOT = '../../../../../../../templates/';
const files = import.meta.glob<string>('../../../../../../../templates/*/**/*.{json,md}', { query: '?raw', import: 'default', eager: true });
const { kits, problems } = readKits(Object.fromEntries(Object.entries(files).map(([path, text]) => [path.slice(ROOT.length), text.replace(/\r\n/g, '\n')])));

class TemplatesHost extends Disposable {
  constructor(channel: IWindowChannel, entitlements: IEntitlementHostService, store: IFileHostService, log: ILogService) {
    super();
    for (const { path, message } of problems) log.error('틀을 읽지 못했습니다', new Error(`${path}: ${message}`));
    this.register(channel.handle(ListTemplates, async () => ({ kits })));
    this.register(
      channel.handle(CreateFromTemplate, async ({ templateId, values, folder, today }) => {
        entitlements.require('templates');
        const template = findTemplate(kits, templateId);
        if (!template) throw new AppError('not_found', `없는 틀입니다: ${templateId}`);
        const uris: Uri[] = [];
        for (const { path, text } of createDocuments(template, values, { today })) uris.push(await store.create(joinPath(folder, parentOf(path)), baseName(path), new TextEncoder().encode(text)));
        return { uris };
      }),
    );
  }
}
hostContributions.register('templates', TemplatesHost, [IWindowChannel, IEntitlementHostService, IFileHostService, ILogService]);

registerAgentTool({
  id: 'template.guide',
  title: '틀의 지침 보기',
  description: '틀로 만든 문서를 채우기 전에 부른다. 어떻게 쓰는지(guide)와 다 됐는지의 기준(criteria)을 준다. 다 채운 뒤 기준마다 스스로 견준다',
  input: { uri: Uri },
  output: { title: z.string(), guide: z.string(), criteria: z.array(z.string()), outdated: z.boolean() },
  access: 'read',
  feature: 'templates',
  target: ({ uri }) => ({ uri, sourceId: null, snapshotId: null, anchor: null, label: baseName(uri) }),
  say: { doing: ({ uri }) => `${baseName(uri)} 틀의 지침 보는 중`, done: ({ title, criteria }) => `「${title}」 지침 봄 · 기준 ${criteria.length}개` },
  async run(accessor, { uri }) {
    const { content } = await accessor.get(IFileHostService).read(uri);
    const template = findTemplate(kits, templateOf(content)?.id ?? '');
    if (!template) throw new AppError('not_found', '틀로 만든 문서가 아닙니다');
    return { title: template.title, guide: template.guide, criteria: template.criteria, outdated: isOutdated(content, template) };
  },
});
