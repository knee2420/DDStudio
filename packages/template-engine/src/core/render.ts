import type { InputValues } from '../contract/types';

const PLACE = /\{\{\s*([a-z]\w*)\s*\}\}/gi;
const SECTION = /\{\{([#^])\s*([a-z]\w*)\s*\}\}(\n?)([\s\S]*?)\{\{\/\s*\2\s*\}\}(\n?)/gi;

/** 값을 한 번만 채운다. 값 안에 든 표기는 글자로 남는다 */
export function render(source: string, values: InputValues): string {
  const filled = (name: string) => (values[name] ?? '').trim() !== '';
  // 구역을 먼저 걸러야 값 안의 글자가 구역으로 읽히지 않는다
  const sections = (text: string): string => text.replace(SECTION, (_, kind: string, name: string, _open: string, inner: string) => (filled(name) === (kind === '#') ? sections(inner) : ''));
  return sections(source).replace(PLACE, (_, name: string) => (values[name] ?? '').trim());
}
export const namesIn = (source: string): string[] => [...new Set([...source.matchAll(/\{\{[#^/]?\s*([a-z]\w*)\s*\}\}/gi)].map((match) => match[1]!))];
