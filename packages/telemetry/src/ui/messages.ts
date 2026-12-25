import en from '../../locales/en.json';
import ko from '../../locales/ko.json';

export type Language = 'ko' | 'en';
export type MessageKey = keyof typeof ko;
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function messagesFor(language: Language): Translate {
  const messages: Record<MessageKey, string> = { ko, en }[language];
  return (key, values = {}) => messages[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

/** 짧은 것은 자세히, 긴 것은 초로 */
export const formatMs = (ms: number): string => (ms >= 10_000 ? `${(ms / 1000).toFixed(1)}s` : ms >= 100 ? `${Math.round(ms)}ms` : ms >= 1 ? `${ms.toFixed(1)}ms` : `${ms.toFixed(2)}ms`);
