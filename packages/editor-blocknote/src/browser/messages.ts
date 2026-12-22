import en from '../../locales/en.json';
import ko from '../../locales/ko.json';
import type { MessageKey } from '../common/messageKey';
import type { EditorServices } from '../common/services';

const MESSAGES: Record<'ko' | 'en', Record<MessageKey, string>> = { ko, en };

/** 화면에 보일 글자 (locales/) */
export function message(services: EditorServices, key: MessageKey): string {
  return MESSAGES[services.language ?? 'ko'][key];
}
