import type { Kit, Template } from '../contract/types';

/**
 * 내장 키트와 작업 폴더 커스텀 키트를 병합한다.
 * 같은 키트 id면 틀을 합치고, 같은 틀 id면 작업 폴더 쪽(workspace)이 우선한다.
 */
export function mergeKits(builtin: readonly Kit[], workspace: readonly Kit[]): Kit[] {
  const byKit = new Map<string, { id: string; title: string; order: number; templates: Map<string, Template> }>();

  const put = (kit: Kit, overrideKitMeta: boolean) => {
    let entry = byKit.get(kit.id);
    if (!entry) {
      entry = { id: kit.id, title: kit.title, order: kit.order, templates: new Map() };
      byKit.set(kit.id, entry);
    } else if (overrideKitMeta) {
      entry.title = kit.title;
      entry.order = kit.order;
    }
    for (const template of kit.templates) entry.templates.set(template.id, template);
  };

  for (const kit of builtin) put(kit, false);
  for (const kit of workspace) put(kit, true);

  return [...byKit.values()]
    .map(({ id, title, order, templates }) => ({
      id,
      title,
      order,
      templates: [...templates.values()].sort((a, b) => a.title.localeCompare(b.title, 'ko')),
    }))
    .filter((kit) => kit.templates.length > 0)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
