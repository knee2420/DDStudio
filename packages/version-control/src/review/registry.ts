import type { Comparison, FormatHandler, FormatRegistry } from '../contract/format';
import type { DiffTools } from '../contract/types';

/** 앞에 있는 형식이 먼저 맡는다. 맡지 못하면 다음 형식으로 넘어간다 */
export function createFormatRegistry(handlers: readonly FormatHandler[], tools: DiffTools): FormatRegistry {
  const ids = handlers.map((handler) => handler.id);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice !== undefined) throw new Error(`같은 이름의 형식이 두 번 등록되었습니다: ${twice}`);
  return {
    compare(input, only) {
      for (const handler of handlers) {
        if ((only && !handler.oneSided) || !handler.accepts(input.path, [input.before, input.after])) continue;
        const result: Comparison | null = handler.compare(input, tools);
        if (!result) continue;
        return { ...result, links: handler.links, body: only ? handler.oneSided!(result.body, only === 'added') : result.body };
      }
      throw new Error(`견줄 수 있는 형식이 없습니다: ${input.path}`);
    },
    merge(path, texts) {
      for (const handler of handlers) {
        const result = handler.merge && handler.accepts(path, Object.values(texts)) ? handler.merge(texts) : null;
        if (result) return result;
      }
      return null;
    },
    isValid: (path, text) => handlers.every((handler) => !handler.isValid || !handler.accepts(path, [text]) || handler.isValid(text, path)),
  };
}
