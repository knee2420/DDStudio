import type { Kit, Template } from '../contract/types';

/** 두 묶음을 합친다. 같은 묶음이면 틀을 모으고, 같은 틀이면 over의 것이 이긴다. 묶음의 이름과 순서도 over를 따른다 */
export function mergeKits<T extends Template>(base: readonly Kit<T>[], over: readonly Kit<T>[]): Kit<T>[] {
  const byKit = new Map<string, { title: string; order: number; templates: Map<string, T> }>();
  for (const { id, title, order, templates } of [...base, ...over]) {
    const known = byKit.get(id)?.templates ?? new Map<string, T>();
    for (const template of templates) known.set(template.id, template);
    byKit.set(id, { title, order, templates: known });
  }
  return [...byKit]
    .map(([id, { templates, ...kit }]) => ({ id, ...kit, templates: [...templates.values()].sort((a, b) => a.title.localeCompare(b.title, 'ko')) }))
    .filter((kit) => kit.templates.length > 0)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
