import { OUTLINE_FORMAT_VERSION, generateNodeId, type OutlineDocument } from '../core';
import { outlineDocumentSchema } from './outlineSchema';

/** 파일을 열지 못한 이유 */
export type OutlineProblem =
  | { reason: 'parse-error' }
  /** `path` 는 처음 어긋난 자리 (예: rootNodes.0.text) */
  | { reason: 'not-an-outline'; path: string }
  | { reason: 'unsupported-version'; version: string };

export type ParseOutlineResult = { success: true; document: OutlineDocument } | ({ success: false } & OutlineProblem);

export function createEmptyOutline(title = ''): OutlineDocument {
  const now = Date.now();
  return { version: OUTLINE_FORMAT_VERSION, id: generateNodeId(), title, rootNodes: [], createdAt: now, updatedAt: now };
}

/**
 * 파일 글자를 문서로 읽는다. 비어 있으면 빈 문서다.
 * 읽은 값을 그대로 돌려주므로, 고치지 않고 다시 저장하면 칸의 순서까지 같다.
 */
export function parseOutline(text: string, title?: string): ParseOutlineResult {
  if (text.trim() === '') return { success: true, document: createEmptyOutline(title) };

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { success: false, reason: 'parse-error' };
  }

  const version = (value as { version?: unknown } | null)?.version;
  if (typeof version === 'string' && version !== OUTLINE_FORMAT_VERSION) {
    return { success: false, reason: 'unsupported-version', version };
  }
  const checked = outlineDocumentSchema.safeParse(value);
  if (!checked.success) return { success: false, reason: 'not-an-outline', path: checked.error.issues[0].path.join('.') };

  // 버전이나 시각이 없는 파일도 연다. 옵시디언의 아웃라이너는 이 칸들이 없으면 열지 못하므로 채워 둔다
  const found = value as Partial<OutlineDocument>;
  if (version === OUTLINE_FORMAT_VERSION && found.createdAt !== undefined && found.updatedAt !== undefined) {
    return { success: true, document: found as OutlineDocument };
  }
  const now = Date.now();
  const document = Object.assign({ version: OUTLINE_FORMAT_VERSION }, found, {
    version: OUTLINE_FORMAT_VERSION,
    createdAt: found.createdAt ?? now,
    updatedAt: found.updatedAt ?? now,
  });
  return { success: true, document: document as OutlineDocument };
}

export function serializeOutline(document: OutlineDocument): string {
  return JSON.stringify(document, null, 2);
}
