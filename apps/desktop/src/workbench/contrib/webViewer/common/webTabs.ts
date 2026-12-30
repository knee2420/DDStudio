import { ErrorShape, RequestId } from 'contracts';
import { z } from 'zod';
import type { IDisposable } from '../../../../base/common/lifecycle';
import type { IObservable } from '../../../../base/common/observable';
import { createServiceIdentifier } from '../../../../platform/instantiation/common/instantiation';
import { defineNotice, defineRequest } from '../../../../platform/ipc/common/ipc';

/** 열어 둔 웹 탭 하나 */
export interface WebTabInfo {
  tabId: string;
  title: string;
  /** 주소 전체. 밖으로 알릴 때는 `toAddress`를 거친다 */
  url: string;
  isActive: boolean;
}
/** 웹 칸이 지금 보이는 페이지를 내놓는 길 */
export interface WebTabReader {
  isShown(): boolean;
  look(): { url: string; title: string };
  read(): Promise<{ html: string; text: string }>;
}

export const IWebTabsService = createServiceIdentifier<IWebTabsService>('webTabsService');
export interface IWebTabsService {
  readonly tabs: IObservable<readonly WebTabInfo[]>;
  attach(tabId: string, reader: WebTabReader): IDisposable;
  /** 화면에 보이고 있는지. 뒤에 가려진 탭이면 false */
  isShown(tabId: string): boolean;
}

/** 알릴 주소. `?` 뒤에는 찾은 말이나 열쇠가 있을 수 있어 뗀다 */
export function toAddress(url: string): string {
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
}

/** 본체는 화면에 부탁할 수 없다. 알리고, 번호가 같은 답을 기다린다. `withContent`는 사람이 허락한 뒤에만 켠다 */
export const ReadWebTab = defineNotice('workbench.web.readTab', { requestId: RequestId, tabId: z.string(), withContent: z.boolean() });
export const AnswerWebTab = defineRequest('workbench.web.answerTab', {
  requestId: RequestId,
  page: z.object({ url: z.url({ protocol: /^https?$/ }), title: z.string(), content: z.object({ html: z.string().max(20_000_000), text: z.string().max(2_000_000) }).nullable() }).nullable(),
  error: ErrorShape.nullable().default(null),
});
