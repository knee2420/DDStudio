import { createDocuments, defaultValues, findTemplate, isOutdated, templateOf } from 'template-engine';
import { Uri } from 'contracts';
import { z } from 'zod';
import { baseName, joinPath, parentOf } from '../../../../../base/common/path';
import { registerAgentTool } from '../../../../../platform/agentTasks/common/agentTool';
import { IFileHostService } from '../../../../../platform/files/node/fileService';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { ITemplateKitsHost } from '../templateKitsHost';

registerAgentTool({
  id: 'template.list',
  title: '틀 목록 보기',
  description: '문서를 만들 수 있는 모든 틀(기본 + 내 틀)과 필요한 입력 항목을 조회한다',
  input: {},
  output: { templates: z.array(z.object({ id: z.string(), kit: z.string(), title: z.string(), description: z.string(), source: z.string(), inputs: z.array(z.object({ id: z.string(), label: z.string(), required: z.boolean(), type: z.string() })) })) },
  access: 'read',
  feature: 'templates',
  say: { doing: () => '틀 목록 살피는 중', done: ({ templates }) => `틀 ${templates.length}개 확인` },
  async run(accessor) {
    return {
      templates: accessor.get(ITemplateKitsHost).current.flatMap((kit) =>
        kit.templates.map((t) => ({
          id: t.id,
          kit: kit.title,
          title: t.title,
          description: t.description,
          source: t.source,
          inputs: t.inputs.map(({ id, label, required, type }) => ({ id, label, required, type })),
        })),
      ),
    };
  },
});

registerAgentTool({
  id: 'template.create',
  title: '틀로 새 문서 만들기',
  description: 'template.list에서 고른 틀과 입력값으로 작업 폴더에 문서를 만든다',
  input: { templateId: z.string(), values: z.record(z.string(), z.string()), folder: Uri.default('') },
  output: { uris: z.array(Uri) },
  access: 'edit',
  feature: 'templates',
  say: { doing: ({ templateId }) => `${templateId} 틀로 문서 만드는 중`, done: ({ uris }) => `문서 ${uris.length}개 만듦` },
  async run(accessor, { templateId, values, folder }, call) {
    const template = findTemplate(accessor.get(ITemplateKitsHost).current, templateId);
    if (!template) throw new AppError('not_found', `없는 틀입니다: ${templateId}`);
    const today = new Date().toLocaleDateString('sv-SE');
    const merged = { ...defaultValues(template, { today }), ...values };
    const store = accessor.get(IFileHostService);
    const uris: Uri[] = [];
    for (const { path, text } of createDocuments(template, merged, { today })) {
      const uri = await store.create(joinPath(folder, parentOf(path)), baseName(path), new TextEncoder().encode(text));
      call.markCreated(uri);
      uris.push(uri);
    }
    return { uris };
  },
});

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
    const kits = accessor.get(ITemplateKitsHost);
    const { content } = await accessor.get(IFileHostService).read(uri);
    const template = findTemplate(kits.current, templateOf(content)?.id ?? '');
    if (!template) throw new AppError('not_found', '틀로 만든 문서가 아닙니다');
    return { title: template.title, guide: template.guide, criteria: template.criteria, outdated: isOutdated(content, template) };
  },
});
