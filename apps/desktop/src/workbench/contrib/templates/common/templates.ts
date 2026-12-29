import { Uri } from 'contracts';
import { z } from 'zod';
import type { IObservable } from '../../../../base/common/observable';
import { defineCommand } from '../../../../platform/commands/common/commands';
import type { Feature } from '../../../../platform/entitlement/common/features';
import { createServiceIdentifier, type ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { defineRequest } from '../../../../platform/ipc/common/ipc';

const Input = z.object({ id: z.string(), label: z.string(), type: z.enum(['text', 'longText', 'choice', 'date']), required: z.boolean(), default: z.string(), hint: z.string(), options: z.array(z.string()) });
export const TemplateInfo = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  version: z.number(),
  inputs: z.array(Input),
  files: z.array(z.object({ from: z.string(), to: z.string(), when: z.string().nullable() })),
  criteria: z.array(z.string()),
  guide: z.string(),
  sources: z.record(z.string(), z.string()),
});
export const KitInfo = z.object({ id: z.string(), title: z.string(), order: z.number(), templates: z.array(TemplateInfo) });
export type KitInfo = z.infer<typeof KitInfo>;

export const ListTemplates = defineRequest('workbench.templates.list', {}, { kits: z.array(KitInfo) });
export const CreateFromTemplate = defineRequest('workbench.templates.create', { templateId: z.string(), values: z.record(z.string(), z.string().max(20_000)), folder: Uri, today: z.iso.date() }, { uris: z.array(Uri).min(1) });

export const OpenTemplates = defineCommand<{ folder: Uri } | void>('template.open');
export const CreateFromTemplateNow = defineCommand<{ templateId: string; values: Record<string, string>; folder: Uri }, { uris: Uri[] }>('template.create');

export const ITemplatesService = createServiceIdentifier<ITemplatesService>('templatesService');
export interface ITemplatesService {
  readonly kits: IObservable<readonly KitInfo[] | null>;
  /** 만들 폴더. 파일 목록에서 열면 그 폴더 */
  readonly folder: IObservable<Uri>;
  setFolder(folder: Uri): void;
  create(templateId: string, values: Readonly<Record<string, string>>, folder: Uri): Promise<Uri[]>;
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
