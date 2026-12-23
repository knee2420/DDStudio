import en from '../../locales/en.json';
import ko from '../../locales/ko.json';

export type Language = 'ko' | 'en';
export type MessageKey = keyof typeof ko;
export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

const TRANSLATE: Record<Language, Translate> = { ko: translator(ko), en: translator(en) };

function translator(messages: Record<MessageKey, string>): Translate {
  return (key, values) => messages[key].replace(/\{(\w+)\}/g, (whole, name: string) => String(values?.[name] ?? whole));
}

export const translateFor = (language: Language): Translate => TRANSLATE[language];
