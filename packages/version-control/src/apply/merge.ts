import type { FormatRegistry } from '../contract/format';
import type { DiffTools, MergeChoice, MergeRegion, MergeResult } from '../contract/types';

const split = (text: string) => text.split(/\r?\n/);

const linesOf = (regions: readonly MergeRegion[]) => regions.flatMap((region) => (region.type === 'merged' ? region.lines : []));

/** 같은 글(base)에서 갈라진 두 글을 합친다. 형식이 스스로 합칠 수 있으면 맡기고, 아니면 줄 단위로 합친다. 줄바꿈 방식은 local을 따른다 */
export function mergeTexts(path: string, base: string, local: string, external: string, formats: FormatRegistry, tools: DiffTools): MergeResult {
  const eol = local.includes('\r\n') ? '\r\n' : '\n';
  const own = formats.merge(path, { base, local, external });
  if (own) {
    const isValid = (text: string) => own.isValid(text) && formats.isValid(path, text);
    const text = own.regions.some((region) => region.type === 'conflict') ? null : linesOf(own.regions).join(eol);
    if (text === null || isValid(text)) return { path, eol, regions: own.regions, text, isValid, ...(own.kept?.length && { kept: own.kept }) };
  }
  let count = 0;
  const regions = tools.merge(split(local), split(base), split(external)).map((region): MergeRegion => ('same' in region ? { type: 'merged', lines: region.same } : { type: 'conflict', id: `conflict:${count++}`, ...region }));
  const result: MergeResult = { path, regions, eol, text: null, isValid: (text) => formats.isValid(path, text) };
  if (count > 0) return result;
  const text = linesOf(regions).join(eol);
  // 줄로는 합쳐졌어도 그 형식으로 읽을 수 없으면 하나를 고르게 한다
  if (!result.isValid(text)) return { ...result, regions: [{ type: 'conflict', id: 'conflict:0', base: split(base), local: split(local), external: split(external) }] };
  return { ...result, text };
}

/** 고르지 않은 충돌이 남았으면 null */
export function resolveMerge(merge: MergeResult, choices: ReadonlyMap<string, MergeChoice>): string | null {
  const lines: string[] = [];
  for (const region of merge.regions) {
    if (region.type === 'merged') {
      lines.push(...region.lines);
      continue;
    }
    const choice = choices.get(region.id);
    if (choice === undefined) return null;
    if (typeof choice === 'object') lines.push(...split(choice.text));
    else if (choice === 'both') lines.push(...region.local, ...region.external);
    else lines.push(...region[choice]);
  }
  return lines.join(merge.eol);
}
