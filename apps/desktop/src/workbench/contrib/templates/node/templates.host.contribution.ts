import { createDocuments, defaultValues, findTemplate, isOutdated, mergeKits, readKits, templateOf } from 'template-engine';
import { Uri } from 'contracts';
import { z } from 'zod';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { baseName, isInside, joinPath, parentOf } from '../../../../base/common/path';
import { registerAgentTool } from '../../../../platform/agentTasks/common/agentTool';
import { IEntitlementHostService } from '../../../../platform/entitlement/common/entitlement';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { ILogService } from '../../../../platform/log/common/log';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { templateExtra } from '../common/templateExtra';
import { CreateFromTemplate, DeleteCustomTemplate, ListTemplates, SaveCustomTemplate, TemplateFolderSetting, TemplatesChanged } from '../common/templates';

// 맨 위 templates 폴더를 앱에 함께 묶는다
const ROOT = '../../../../../../../templates/';
const builtinRaw = import.meta.glob<string>('../../../../../../../templates/*/**/*.{json,md}', { query: '?raw', import: 'default', eager: true });
const { kits: builtinKits, problems: builtinProblems } = readKits(
  Object.fromEntries(Object.entries(builtinRaw).map(([path, text]) => [path.slice(ROOT.length), text.replace(/\r\n/g, '\n')])),
  { extra: templateExtra('builtin') },
);

const CUSTOM_ROOT = TemplateFolderSetting.initial;
const safeSlug = (raw: string, fallback: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || fallback;

type Kits = typeof builtinKits;
let cachedKits: Kits = builtinKits;

async function loadWorkspaceKits(workspaces: IWorkspaceHostService, log: ILogService): Promise<Kits> {
  const provider = workspaces.current?.files;
  if (!provider) return [];
  const exists = await provider.exists(CUSTOM_ROOT).catch(() => false);
  if (!exists) return [];
  const entries = await provider.listNames(CUSTOM_ROOT, { recursive: true }).catch(() => []);
  const relevant = entries.filter((entry) => entry.kind === 'file' && /\.(json|md|outline)$/i.test(entry.path));
  if (relevant.length === 0) return [];
  const prefix = `${CUSTOM_ROOT}/`;
  const files: Record<string, string> = {};
  await Promise.all(
    relevant.map(async (entry) => {
      try {
        const { content } = await provider.readFile(entry.path);
        const rel = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path;
        files[rel] = content.replace(/\r\n/g, '\n');
      } catch {
        // 읽지 못한 파일은 건너뛴다
      }
    }),
  );
  const { kits, problems } = readKits(files, { extra: templateExtra('workspace') });
  for (const { path, message } of problems) log.warn(`내 틀을 읽지 못했습니다 (${path}): ${message}`);
  return kits;
}

class TemplatesHost extends Disposable {
  constructor(
    private readonly channel: IWindowChannel,
    entitlements: IEntitlementHostService,
    private readonly files: IFileHostService,
    private readonly workspaces: IWorkspaceHostService,
    private readonly log: ILogService,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    for (const { path, message } of builtinProblems) log.error('틀을 읽지 못했습니다', new Error(`${path}: ${message}`));

    const refresh = async (): Promise<Kits> => {
      const workspaceKits = await loadWorkspaceKits(this.workspaces, this.log);
      cachedKits = mergeKits(builtinKits, workspaceKits);
      return cachedKits;
    };
    const notifyRefresh = () => {
      void refresh()
        .then((kits) => this.channel.notify(TemplatesChanged, { kits }))
        .catch(onUnexpectedError);
    };

    this.register(workspaces.onDidChange(() => notifyRefresh()));
    this.register(
      files.onDidChange((changes) => {
        if (changes.some(({ uri, oldUri }) => isInside(uri, CUSTOM_ROOT) || (oldUri !== null && isInside(oldUri, CUSTOM_ROOT)))) {
          notifyRefresh();
        }
      }),
    );

    this.register(channel.handle(ListTemplates, () => this.telemetry.measure('features.templates.list', async () => ({ kits: await refresh() }))));
    this.register(
      channel.handle(CreateFromTemplate, ({ templateId, values, folder, today }) =>
        this.telemetry.measure('features.templates.create', { attributes: { templateId } }, async () => {
          entitlements.require('templates');
          const kits = await refresh();
          const template = findTemplate(kits, templateId);
          if (!template) throw new AppError('not_found', `없는 틀입니다: ${templateId}`);
          const uris: Uri[] = [];
          for (const { path, text } of createDocuments(template, values, { today })) {
            uris.push(await this.files.create(joinPath(folder, parentOf(path)), baseName(path), new TextEncoder().encode(text)));
          }
          return { uris };
        }),
      ),
    );
    this.register(
      channel.handle(SaveCustomTemplate, (input) =>
        this.telemetry.measure('features.templates.saveCustom', async () => {
          entitlements.require('templates');
          const provider = this.workspaces.require().files;
          const kitId = safeSlug(input.kitId, 'custom-kit');
          const slug = safeSlug(input.templateSlug, 'template');
          const kitDir = joinPath(CUSTOM_ROOT, kitId);
          const tplDir = joinPath(kitDir, slug);
          const filesDir = joinPath(tplDir, 'files');
          const guideDir = joinPath(tplDir, 'guide');
          await provider.mkdir(filesDir);
          await provider.mkdir(guideDir);
          const kitJsonPath = joinPath(kitDir, 'kit.json');
          if (!(await provider.exists(kitJsonPath))) {
            await provider.writeFile(kitJsonPath, JSON.stringify({ title: input.kitTitle.trim() || '내 틀', order: 0 }, null, 2) + '\n');
          }
          const manifest = {
            title: input.title.trim(),
            description: input.description.trim(),
            version: 1,
            tags: input.tags.filter(Boolean),
            inputs: input.inputs,
            files: [{ from: 'files/main.md', to: input.filename.trim() || '{{title}}.md' }],
            guide: input.guide.trim() ? 'guide/writing.md' : null,
            criteria: input.criteria.filter(Boolean),
          };
          await provider.writeFile(joinPath(tplDir, 'template.json'), JSON.stringify(manifest, null, 2) + '\n');
          await provider.writeFile(joinPath(filesDir, 'main.md'), input.body);
          if (input.guide.trim()) await provider.writeFile(joinPath(guideDir, 'writing.md'), input.guide);
          const kits = await refresh();
          this.channel.notify(TemplatesChanged, { kits });
          return { templateId: `${kitId}/${slug}`, kits };
        }),
      ),
    );
    this.register(
      channel.handle(DeleteCustomTemplate, ({ templateId }) =>
        this.telemetry.measure('features.templates.deleteCustom', async () => {
          entitlements.require('templates');
          const provider = this.workspaces.require().files;
          const [kitId, slug] = templateId.split('/');
          if (!kitId || !slug) throw new AppError('invalid', '지울 수 없는 틀 이름입니다');
          const tplDir = joinPath(CUSTOM_ROOT, kitId, slug);
          if (await provider.exists(tplDir)) await provider.moveToTrash(tplDir);
          const kits = await refresh();
          this.channel.notify(TemplatesChanged, { kits });
          return { kits };
        }),
      ),
    );
  }
}
hostContributions.register('templates', TemplatesHost, [IWindowChannel, IEntitlementHostService, IFileHostService, IWorkspaceHostService, ILogService, ITelemetryService]);

registerAgentTool({
  id: 'template.list',
  title: '틀 목록 보기',
  description: '문서를 만들 수 있는 모든 틀(기본 + 내 틀)과 필요한 입력 항목을 조회한다',
  input: {},
  output: { templates: z.array(z.object({ id: z.string(), kit: z.string(), title: z.string(), description: z.string(), source: z.string(), inputs: z.array(z.object({ id: z.string(), label: z.string(), required: z.boolean(), type: z.string() })) })) },
  access: 'read',
  feature: 'templates',
  say: { doing: () => '틀 목록 살피는 중', done: ({ templates }) => `틀 ${templates.length}개 확인` },
  async run() {
    return {
      templates: cachedKits.flatMap((kit) =>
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
    const template = findTemplate(cachedKits, templateId);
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
    const { content } = await accessor.get(IFileHostService).read(uri);
    const template = findTemplate(cachedKits, templateOf(content)?.id ?? '');
    if (!template) throw new AppError('not_found', '틀로 만든 문서가 아닙니다');
    return { title: template.title, guide: template.guide, criteria: template.criteria, outdated: isOutdated(content, template) };
  },
});
