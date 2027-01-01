import { createDocuments, findTemplate } from 'template-engine';
import type { Uri } from 'contracts';
import { onUnexpectedError } from '../../../../base/common/event';
import { Disposable } from '../../../../base/common/lifecycle';
import { baseName, isInside, joinPath, parentOf } from '../../../../base/common/path';
import { IFileHostService } from '../../../../platform/files/node/fileService';
import { hostContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { IWindowChannel } from '../../../../platform/ipc/common/channels';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry';
import { IWorkspaceHostService } from '../../../../platform/workspaces/common/workspaces';
import { CreateFromTemplate, DeleteCustomTemplate, ListTemplates, SaveCustomTemplate, TemplatesChanged } from '../common/templates';
import { CUSTOM_ROOT, ITemplateKitsHost } from './templateKitsHost';

const safeSlug = (raw: string, fallback: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || fallback;

class TemplatesHost extends Disposable {
  constructor(
    private readonly channel: IWindowChannel,
    private readonly files: IFileHostService,
    private readonly workspaces: IWorkspaceHostService,
    kits: ITemplateKitsHost,
    private readonly telemetry: ITelemetryService,
  ) {
    super();
    const refresh = () => kits.refresh();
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
hostContributions.register('templates', TemplatesHost, [IWindowChannel, IFileHostService, IWorkspaceHostService, ITemplateKitsHost, ITelemetryService]);
