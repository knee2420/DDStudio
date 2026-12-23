import { createContext, useContext } from 'react';
import en from '../../locales/en.json';
import ko from '../../locales/ko.json';

export type Language = 'ko' | 'en';
export type MessageKey = keyof typeof ko;
export const MESSAGES: Record<Language, Record<MessageKey, string>> = { ko, en };

export const LanguageContext = createContext<Language>('ko');
export function useMessages(): Record<MessageKey, string> {
  return MESSAGES[useContext(LanguageContext)];
}
