import type { CreatedFile, InputValues, Kit, Template } from '../contract/types';
import { render } from './render';

export const findTemplate = <T extends Template>(kits: readonly Kit<T>[], id: string): T | undefined => kits.flatMap(({ templates }) => templates).find((template) => template.id === id);
/** 처음 채워 둘 값 */
export const defaultValues = ({ inputs }: Template, { today }: { today: string }): Record<string, string> =>
  Object.fromEntries(inputs.map(({ id, type, default: value }) => [id, value || (type === 'date' ? today : '')]));

const isTruthy = (value: string | undefined, type?: string): boolean => {
  const trimmed = (value ?? '').trim();
  if (type === 'boolean') return trimmed === 'true' || trimmed === '1' || trimmed === 'yes';
  return trimmed !== '';
};

/** 못 채운 항목의 id. 고르는 것은 있는 것 가운데 골라야 한다 */
export const checkValues = ({ inputs }: Template, values: InputValues): string[] =>
  inputs.filter(({ id, type, required, options }) => {
    const value = (values[id] ?? '').trim();
    if (type === 'boolean') return required && !isTruthy(value, 'boolean');
    return value === '' ? required : type === 'choice' && !options.includes(value);
  }).map(({ id }) => id);

export function createDocuments(template: Template, values: InputValues, { today }: { today: string }): CreatedFile[] {
  const missing = checkValues(template, values);
  if (missing.length > 0) throw new Error(`채우지 않은 항목이 있습니다: ${missing.join(', ')}`);
  const typeOf = new Map(template.inputs.map(({ id, type }) => [id, type]));
  const normalized = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, typeOf.get(key) === 'boolean' ? (isTruthy(value, 'boolean') ? 'true' : '') : value]),
  );
  const all: Record<string, string> = { ...normalized, today };
  const names = Object.fromEntries(Object.entries(all).map(([name, value]) => [name, fileName(value)]));
  return template.files
    .filter(({ when }) => when === null || isTruthy(all[when], typeOf.get(when)))
    .map(({ from, to }) => {
      const text = render(template.sources[from]!, all);
      return { path: render(to, names), text: /\.md$/.test(from) ? stamp(text, template) : text };
    });
}
/** 윈도우에서도 되는 이름. 빈 이름은 만들지 않는다 */
const fileName = (value: string): string => value.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '').slice(0, 80) || '제목 없음';

const STAMP = /^template: "?([^@\s"]+)@(\d+)"?$/m;
const headOf = (text: string) => /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text)?.[1];
function stamp(text: string, { id, version }: Template): string {
  const line = `template: ${id}@${version}`;
  return headOf(text) === undefined ? `---\n${line}\n---\n\n${text}` : text.replace(/^---\n/, `---\n${line}\n`);
}
/** 어느 틀로 만든 문서인지 */
export function templateOf(text: string): { id: string; version: number } | null {
  const match = STAMP.exec(headOf(text.replace(/\r\n/g, '\n')) ?? '');
  return match ? { id: match[1]!, version: Number(match[2]) } : null;
}
export const isOutdated = (text: string, template: Template): boolean => (templateOf(text)?.version ?? template.version) < template.version;
