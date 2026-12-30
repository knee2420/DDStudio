import { createVersionControl, type CheckpointStorage, type DocumentBlock, type FileReview, type VersionControl } from 'version-control';
import { readMarkdownTree } from './documentText';
import { requireMarkdownEngine } from './markdownEngine';

/** 문서 편집기가 나눈 블록을 비교가 아는 모양으로. 규칙은 편집기의 약속(`block`)에만 적는다 */
export function readDocumentBlocks(text: string): DocumentBlock[] {
  const { blockRules } = requireMarkdownEngine();
  const at = new Map<string, number>();
  return readMarkdownTree(text).map(({ nodeId, type, start, end, parentId, options }, index) => {
    at.set(nodeId, index);
    const rule = blockRules.get(type);
    const { title, format } = options;
    // 칸마다 견주는 표는 `|`로 적은 것뿐이다
    const role = rule?.role === 'table' && format !== 'pipe' ? undefined : rule?.role;
    return {
      kind: type,
      start,
      end,
      parent: parentId === null ? null : at.get(parentId)!,
      unit: rule?.approve ?? 'whole',
      ...(rule && { label: rule.title }),
      ...(typeof title === 'string' && { title }),
      ...(role && { role }),
    };
  });
}

/**
 * 앱에서 두 글을 견주는 엔진은 모두 여기서 만든다. 그래야 에이전트, 승인 화면, 버전 비교가 문서를 똑같이 나눈다.
 * 문서(.md)를 견주기 전에는 `ensureMarkdownEngine()`을 기다린다
 */
export const createDocumentCompare = (storage?: CheckpointStorage): VersionControl => createVersionControl(storage, { readBlocks: readDocumentBlocks });

const engine = createDocumentCompare();
/** 두 글에서 바뀐 곳. 같으면 null */
export function compareText(path: string, before: string, after: string): FileReview | null {
  if (before === after) return null;
  return engine.review([{ path, content: before }], [{ path, content: after }]).getState().files[0] ?? null;
}
