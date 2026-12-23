import type { FileContent } from '../contract/types';
import { extension } from './paths';

export const isJsonPath = (path: string): boolean => ['json', 'outline'].includes(extension(path));

export interface JsonText {
  value: unknown;
  write(value: unknown): string;
  /** 읽고 그대로 다시 쓰면 원문과 같은지. 다르면 일부만 고칠 때 손대지 않은 곳의 모양이 바뀐다 */
  exact: boolean;
}

/** 들여쓰기와 끝 줄바꿈을 기억해 같은 모양으로 다시 쓴다 */
export function readJson(text: FileContent): JsonText | null {
  if (typeof text !== 'string') return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const crlf = text.includes('\r\n');
  const plain = text.replaceAll('\r\n', '\n');
  const indent = /^[[{]\n([ \t]+)/.exec(plain)?.[1] ?? '';
  const tail = /\s*$/.exec(plain)![0];
  const write = (next: unknown) => {
    const result = JSON.stringify(next, null, indent) + tail;
    return crlf ? result.replaceAll('\n', '\r\n') : result;
  };
  return { value, write, exact: write(value) === text };
}
