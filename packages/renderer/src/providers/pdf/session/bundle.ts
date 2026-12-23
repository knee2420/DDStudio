import type { AnnotationBundle } from '@embedpdf/engine-core/runtime';
import { PdfError } from './error';

const FORMAT = 'ddstudio/pdf-marks';

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
};

/** 표시를 글로 저장한다. 도장 그림 같은 바이트는 base64로 */
export function encodeMarks(bundle: AnnotationBundle): string {
  const resources = Object.fromEntries(Object.entries(bundle.resources).map(([id, bytes]) => [id, toBase64(bytes)]));
  return JSON.stringify({ format: FORMAT, version: 1, bundle: { ...bundle, resources } });
}

/** 틀만 확인한다. 안의 내용은 엔진이 얹기 전에 다시 검사한다 */
export function decodeMarks(json: string): AnnotationBundle {
  try {
    const file = JSON.parse(json) as { format?: string; version?: number; bundle: Omit<AnnotationBundle, 'resources'> & { resources: Record<string, string> } };
    if (file.format !== FORMAT || file.version !== 1 || !Array.isArray(file.bundle.items)) throw new Error('형식이 다릅니다');
    const resources = Object.fromEntries(Object.entries(file.bundle.resources).map(([id, text]) => [id, Uint8Array.from(atob(text), (char) => char.charCodeAt(0))]));
    return { ...file.bundle, resources };
  } catch (error) {
    throw new PdfError('invalidInput', '표시 파일을 읽을 수 없습니다', { cause: error });
  }
}
