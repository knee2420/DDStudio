import { readJson } from './jsonText';
import { extension } from './paths';
import type { DiffTools, MergeChoice, MergeRegion, MergeResult } from './types';

/** 고친 결과가 그 파일 종류로 읽히는지 */
export const isReadable = (path: string, text: string): boolean => !['json', 'outline'].includes(extension(path)) || readJson(text) !== null;

const split = (text: string) => text.split(/\r?\n/);

/** 같은 글(base)에서 갈라진 두 글을 합친다. 줄바꿈 방식은 local을 따른다 */
export function mergeTexts(path: string, base: string, local: string, external: string, tools: DiffTools): MergeResult {
  const eol = local.includes('\r\n') ? '\r\n' : '\n';
  let count = 0;
  const regions = tools.merge(split(local), split(base), split(external)).map((region): MergeRegion => ('same' in region ? { type: 'merged', lines: region.same } : { type: 'conflict', id: `conflict:${count++}`, ...region }));
  const result: MergeResult = { path, regions, eol, text: null };
  if (count > 0) return result;
  const text = regions.flatMap((region) => (region.type === 'merged' ? region.lines : [])).join(eol);
  // 줄로는 합쳐졌어도 깨진 JSON이면 하나를 고르게 한다
  if (!isReadable(path, text)) return { ...result, regions: [{ type: 'conflict', id: 'conflict:0', base: split(base), local: split(local), external: split(external) }] };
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
