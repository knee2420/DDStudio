import { Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import type { Feature } from '../../../../platform/entitlement/common/features';
import { createServiceIdentifier, type ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';
import { defineSetting } from '../../../../platform/settings/common/settings';

export const TEMPLATES_VIEW = 'templates';
export const TEMPLATES_PANEL = 'templates';
export type TemplateTabMode = 'hub' | 'use' | 'author';

export const TemplateFolderSetting = defineSetting({
  key: 'templates.folder',
  title: '내 틀 폴더',
  schema: z.string(),
  initial: '.ddstudio/templates' as string,
});

const Input = z.object({
  id: z.string(),
  label: z.string(),
  type: z.enum(['text', 'longText', 'choice', 'date', 'boolean']),
  required: z.boolean(),
  default: z.string(),
  hint: z.string(),
  options: z.array(z.string()),
});
export type TemplateInputInfo = z.infer<typeof Input>;

const SectionNoteSeedSchema = z.object({ heading: z.string(), note: z.string() });

export const TemplateInfo = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  version: z.number(),
  tags: z.array(z.string()).default([]),
  source: z.enum(['builtin', 'workspace']).default('builtin'),
  inputs: z.array(Input),
  files: z.array(z.object({ from: z.string(), to: z.string(), when: z.string().nullable() })),
  criteria: z.array(z.string()),
  sectionNotes: z.array(SectionNoteSeedSchema).default([]),
  guide: z.string(),
  sources: z.record(z.string(), z.string()),
});
export type TemplateInfo = z.infer<typeof TemplateInfo>;

export const KitInfo = z.object({ id: z.string(), title: z.string(), order: z.number(), templates: z.array(TemplateInfo) });
export type KitInfo = z.infer<typeof KitInfo>;

export const CustomTemplateInput = z.object({
  kitId: z.string().min(1),
  kitTitle: z.string().min(1),
  templateSlug: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  tags: z.array(z.string()).default([]),
  inputs: z.array(Input),
  criteria: z.array(z.string()).default([]),
  guide: z.string().default(''),
  body: z.string().min(1),
  filename: z.string().min(1),
});
export type CustomTemplateInput = z.infer<typeof CustomTemplateInput>;

export const ListTemplates = defineRequest('workbench.templates.list', {}, { kits: z.array(KitInfo) });
export const CreateFromTemplate = defineRequest(
  'workbench.templates.create',
  { templateId: z.string(), values: z.record(z.string(), z.string().max(20_000)), folder: Uri, today: z.iso.date() },
  { uris: z.array(Uri).min(1) },
  { feature: 'templates' },
);
export const SaveCustomTemplate = defineRequest('workbench.templates.saveCustom', CustomTemplateInput.shape, { templateId: z.string(), kits: z.array(KitInfo) }, { feature: 'templates' });
export const DeleteCustomTemplate = defineRequest('workbench.templates.deleteCustom', { templateId: z.string() }, { kits: z.array(KitInfo) }, { feature: 'templates' });
export const TemplatesChanged = defineNotice('workbench.templates.changed', { kits: z.array(KitInfo) });

export const OpenTemplates = defineCommand<{ folder?: Uri; templateId?: string; mode?: TemplateTabMode } | void>('template.open');
export const OpenTemplateHub = defineCommand('template.hub');
export const OpenTemplateAuthor = defineCommand<{ templateId?: string; fromUri?: Uri } | void>('template.author');
export const SaveAsTemplate = defineCommand('template.saveAs');
export const CreateFromTemplateNow = defineCommand<{ templateId: string; values: Record<string, string>; folder: Uri }, { uris: Uri[] }>('template.create');

export interface AuthorDraft {
  templateId?: string;
  kitId: string;
  kitTitle: string;
  templateSlug: string;
  title: string;
  description: string;
  tags: string[];
  inputs: TemplateInputInfo[];
  criteria: string[];
  guide: string;
  body: string;
  filename: string;
}

export const ITemplatesService = createServiceIdentifier<ITemplatesService>('templatesService');
export interface ITemplatesService {
  readonly kits: IObservable<readonly KitInfo[] | null>;
  /** 만들 폴더. 파일 목록에서 열면 그 폴더 */
  readonly folder: IObservable<Uri>;
  /** 현재 선택된 틀 id */
  readonly selectedId: IObservable<string | null>;
  /** 중앙 탭의 활성 모드 (허브 · 만들기 · 제작/편집) */
  readonly mode: IObservable<TemplateTabMode>;
  /** 최근 사용한 틀 id 목록 */
  readonly recentIds: IObservable<readonly string[]>;
  /** 제작/편집기 초기 초안 */
  readonly authorDraft: IObservable<AuthorDraft | null>;
  setFolder(folder: Uri): void;
  select(templateId: string | null, mode?: TemplateTabMode): void;
  setMode(mode: TemplateTabMode): void;
  setAuthorDraft(draft: AuthorDraft | null): void;
  find(templateId: string): TemplateInfo | undefined;
  create(templateId: string, values: Readonly<Record<string, string>>, folder: Uri): Promise<Uri[]>;
  saveCustom(input: CustomTemplateInput): Promise<string>;
  deleteCustom(templateId: string): Promise<void>;
}

/** 만든 뒤에 이어서 할 일. 틀은 누가 채우는지 모른다 */
export interface TemplateFollowUp {
  id: string;
  label: string;
  feature: Feature;
  run(accessor: ServicesAccessor, made: { title: string; uris: readonly Uri[] }): void | Promise<void>;
}
const followUps: TemplateFollowUp[] = [];
export const registerTemplateFollowUp = (followUp: TemplateFollowUp): void => void followUps.push(followUp);
export const getTemplateFollowUps = (): readonly TemplateFollowUp[] => followUps;

/** 틀로 문서를 만든 직후 기존 기능(서재·스캐폴드·섹션노트 등)을 자동 시딩하는 확장점 */
export interface TemplateSeedContext {
  template: TemplateInfo;
  uris: readonly Uri[];
  references: readonly Uri[];
  folder: Uri;
}
export interface TemplateSeeder {
  id: string;
  run(accessor: ServicesAccessor, context: TemplateSeedContext): void | Promise<void>;
}
const seeders: TemplateSeeder[] = [];
export const registerTemplateSeeder = (seeder: TemplateSeeder): void => void seeders.push(seeder);
export const getTemplateSeeders = (): readonly TemplateSeeder[] => seeders;
