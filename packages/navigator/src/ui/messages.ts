import en from '../../locales/en.json';
import ko from '../../locales/ko.json';

export type Language = 'ko' | 'en';
export type Messages = Record<keyof typeof ko, string>;

export const messagesFor = (language: Language): Messages => ({ ko, en })[language];
