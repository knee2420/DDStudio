import type { PropertyValue } from './frontmatter';

export const PROPERTY_KINDS = ['text', 'list', 'number', 'checkbox', 'date', 'datetime', 'tags'] as const;
export type PropertyKind = (typeof PROPERTY_KINDS)[number];

/** 새 속성의 처음 값 */
export const EMPTY_VALUES: Record<PropertyKind, PropertyValue> = { text: '', list: [], number: 0, checkbox: false, date: '', datetime: '', tags: [] };

/** 값의 모양으로 종류를 가린다. 파일에는 종류가 적히지 않는다. 겹겹이 든 값처럼 종류가 없으면 null */
export function propertyKind(name: string, value: PropertyValue): PropertyKind | null {
  if (name === 'tags') return 'tags';
  if (Array.isArray(value)) return value.every((item) => typeof item !== 'object' || item === null) ? 'list' : null;
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'number') return 'number';
  if (value !== null && typeof value === 'object') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return 'date';
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(value ?? '')) return 'datetime';
  return 'text';
}

/** 입력한 글자를 그 종류의 값으로 바꾼다. 목록은 쉼표로 나눈다 */
export function parseProperty(kind: PropertyKind, text: string): PropertyValue {
  if (kind === 'list' || kind === 'tags') return text.split(',').map((item) => item.trim().replace(/^#/, '')).filter(Boolean);
  if (kind === 'number') return text === '' || Number.isNaN(Number(text)) ? null : Number(text);
  return text;
}
