import { contribExtensions, documentBlockRules, readDocumentBlocks, type Contribution } from 'editor-blocknote';
import type { ReadDocumentBlocks } from '../src/index';

/** 편집기의 블록 규칙을 비교에 넘기는 예. 앱도 이렇게 이어 준다 */
export function blocksFrom(extensions: readonly Contribution[]): ReadDocumentBlocks {
  const rules = documentBlockRules(extensions);
  return (text) =>
    readDocumentBlocks(text, extensions).map(({ type, start, end, parentIndex, options }) => {
      const rule = rules.get(type);
      return {
        kind: type,
        start,
        end,
        parent: parentIndex,
        unit: rule?.approve ?? 'whole',
        ...(rule && { label: rule.title }),
        ...(typeof options.title === 'string' && { title: options.title }),
        // 칸마다 견주는 표는 `|`로 적은 것뿐이다
        ...(rule?.role && !(rule.role === 'table' && options.format !== 'pipe') && { role: rule.role }),
      };
    });
}

export const readBlocks = blocksFrom(contribExtensions());
