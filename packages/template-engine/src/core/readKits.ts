import { z } from 'zod';
import type { Kit, Template, TemplateProblem } from '../contract/types';
import { namesIn } from './render';

const KitFile = z.strictObject({ title: z.string().min(1), order: z.number().default(100) });
const TemplateFile = z.strictObject({
  title: z.string().min(1),
  description: z.string().default(''),
  version: z.number().int().positive(),
  tags: z.array(z.string()).default([]),
  inputs: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z][\w]*$/i, '영어로 시작하는 이름이어야 합니다'),
        label: z.string().min(1),
        type: z.enum(['text', 'longText', 'choice', 'date', 'boolean']).default('text'),
        required: z.boolean().default(false),
        default: z.string().default(''),
        hint: z.string().default(''),
        options: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  files: z.array(z.strictObject({ from: z.string(), to: z.string(), when: z.string().nullable().default(null) })).min(1),
});

/** `template.json`에 앱이 더하는 칸 */
export interface TemplateExtra<S extends z.ZodRawShape, X extends object> {
  shape: S;
  /** 적힌 것을 틀에 더할 칸으로. textOf는 틀의 폴더 안에 있는 글 */
  read(fields: z.output<z.ZodObject<S>>, textOf: (path: string) => string | undefined): X;
}
export const defineTemplateExtra = <S extends z.ZodRawShape, X extends object>(extra: TemplateExtra<S, X>): TemplateExtra<S, X> => extra;
type Found = z.infer<typeof TemplateFile>;

/** `game-kit/gdd/template.json`처럼 적은 길과 글을 받아 틀로 읽는다. 모르는 칸이 있으면 잘못된 틀이다 */
export function readKits<S extends z.ZodRawShape = Record<never, never>, X extends object = Record<never, never>>(files: Readonly<Record<string, string>>, { extra }: { extra?: TemplateExtra<S, X> } = {}): { kits: Kit<Template & X>[]; problems: TemplateProblem[] } {
  const shape = (extra ? TemplateFile.extend(extra.shape) : TemplateFile) as z.ZodType<Found>;
  const problems: TemplateProblem[] = [];
  const read = <Shape>(path: string, shape: z.ZodType<Shape>): Shape | null => {
    try {
      return shape.parse(JSON.parse(files[path]!));
    } catch (error) {
      problems.push({ path, message: error instanceof z.ZodError ? error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(', ') : 'JSON이 아닙니다' });
      return null;
    }
  };
  const kits = Object.keys(files).flatMap((path): Kit<Template & X>[] => {
    const id = /^([^/]+)\/kit\.json$/.exec(path)?.[1];
    const kit = id && read(path, KitFile);
    if (!kit) return [];
    const templates = Object.keys(files).filter((each) => each.startsWith(`${id}/`) && each.split('/').length === 3 && each.endsWith('/template.json')).sort().flatMap((each) => {
      const found = read(each, shape);
      const template = found && toTemplate(each, found, files, extra);
      if (!template) return [];
      const wrong = validateTemplate(template);
      problems.push(...wrong.map((message) => ({ path: each, message })));
      return wrong.length > 0 ? [] : [template];
    });
    return [{ id, title: kit.title, order: kit.order, templates }];
  });
  return { kits: kits.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)), problems };
}

function toTemplate<S extends z.ZodRawShape, X extends object>(path: string, found: Found, files: Readonly<Record<string, string>>, extra?: TemplateExtra<S, X>): Template & X {
  const folder = path.slice(0, path.lastIndexOf('/') + 1);
  const { title, description, version, tags, inputs } = found;
  const template: Template = {
    id: folder.slice(0, -1), title, description, version, tags, inputs, files: found.files,
    sources: Object.fromEntries(found.files.flatMap(({ from }) => (files[folder + from] === undefined ? [] : [[from, files[folder + from]!]]))),
  };
  // 앱의 칸이 틀의 칸을 덮지는 못한다
  return { ...extra?.read(found as unknown as z.output<z.ZodObject<S>>, (each) => files[folder + each]), ...template } as Template & X;
}

/** 틀의 입력·파일·변수 참조가 맞는지 검사해 문제 목록을 돌려준다 */
export function validateTemplate({ inputs, files, sources }: Pick<Template, 'inputs' | 'files' | 'sources'>): string[] {
  const names = new Set([...inputs.map(({ id }) => id), 'today']);
  return [
    ...inputs.filter(({ type, options }) => type === 'choice' && options.length === 0).map(({ id }) => `고를 것이 없습니다: ${id}`),
    ...files.flatMap(({ from, to, when }) => {
      const source = sources[from];
      if (source === undefined) return [`원본이 없습니다: ${from}`];
      if (to.startsWith('/') || to.split(/[\\/]/).includes('..')) return [`폴더 밖에는 만들 수 없습니다: ${to}`];
      return [...namesIn(source), ...namesIn(to), ...(when === null ? [] : [when])].filter((name) => !names.has(name)).map((name) => `${from}: 없는 입력 항목입니다: ${name}`);
    }),
  ];
}
