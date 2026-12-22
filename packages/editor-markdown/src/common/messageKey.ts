import type ko from '../../locales/ko.json';

/** 화면에 보일 글자의 이름. 글자를 읽는 일은 화면 쪽(browser/messages.ts)이 한다 */
export type MessageKey = keyof typeof ko;
