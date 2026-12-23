import en from '../../locales/en.json';
import ko from '../../locales/ko.json';

export type Language = 'ko' | 'en';
export type MessageKey = keyof typeof ko;
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function messagesFor(language: Language): Translate {
  const messages: Record<MessageKey, string> = { ko, en }[language];
  return (key, values = {}) => messages[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}
