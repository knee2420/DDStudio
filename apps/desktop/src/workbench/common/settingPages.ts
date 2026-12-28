import type { ComponentType } from 'react';
import { defineCommand } from '../../platform/commands/common/commands';
import type { Setting } from '../../platform/settings/common/settings';

/** 설정 창을 연다. page를 주면 그 쪽부터. 맡는 것은 contrib/preferences다 */
export const OpenSettings = defineCommand<{ page: string | null }>('settings.open');

/** 설정 창의 한 쪽. 기능이 자기 것을 등록하면 왼쪽 목록에 나온다 */
export interface SettingPage {
  id: string;
  title: string;
  order: number;
  /** 줄로 다 보일 수 없는 것. 없으면 이 쪽에 등록한 설정만 줄로 나온다 */
  component?: ComponentType;
}
const pages = new Map<string, SettingPage>();
export function registerSettingPage(page: SettingPage): void {
  if (pages.has(page.id)) throw new Error(`이미 있는 설정 쪽입니다: ${page.id}`);
  pages.set(page.id, page);
}
export const getSettingPages = (): readonly SettingPage[] => [...pages.values()].sort((a, b) => a.order - b.order);

/** 설정 하나를 보일 줄. 켜고 끄는 것이거나, 몇 가지 가운데 고르는 것 */
export interface SettingRow {
  page: string;
  order: number;
  setting: Setting<boolean> | Setting<string>;
  detail: string;
  /** 고르는 것이면 값마다의 이름 */
  choices?: readonly { value: string; label: string }[];
}
const rows: SettingRow[] = [];
export function registerSettingRow<T extends boolean | string>(setting: Setting<T>, row: { page: string; order: number; detail: string } & (T extends boolean ? { choices?: undefined } : { choices: readonly { value: T; label: string }[] })): void {
  // 값의 종류는 위의 타입이 맞춰 준다. 저장할 때 스키마로 한 번 더 본다
  rows.push({ ...row, setting: setting as unknown as SettingRow['setting'] });
}
export const getSettingRows = (page: string): readonly SettingRow[] => rows.filter((row) => row.page === page).sort((a, b) => a.order - b.order);

registerSettingPage({ id: 'look', title: '화면', order: 1 });
registerSettingPage({ id: 'documents', title: '문서와 링크', order: 2 });
