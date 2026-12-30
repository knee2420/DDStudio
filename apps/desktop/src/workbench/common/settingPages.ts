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
  /** 개발 중인 앱에서만 보인다. 묶어서 나간 앱의 목록에는 없다 */
  isDeveloperOnly?: boolean;
  /** 줄로 다 보일 수 없는 것. 없으면 이 쪽에 등록한 설정만 줄로 나온다 */
  component?: ComponentType;
  /** 줄들의 위에 둘 것. 미리 보기처럼. tabs는 묶음마다 지금 고른 것 */
  header?: ComponentType<{ tabs: Readonly<Record<string, string>> }>;
}
const pages = new Map<string, SettingPage>();
export function registerSettingPage(page: SettingPage): void {
  if (pages.has(page.id)) throw new Error(`이미 있는 설정 쪽입니다: ${page.id}`);
  pages.set(page.id, page);
}
export const getSettingPages = (): readonly SettingPage[] => [...pages.values()].sort((a, b) => a.order - b.order);

export interface SettingRange {
  min: number;
  max: number;
  step: number;
  /** 숫자 뒤에 보일 단위 */
  unit: string;
}
export type SettingControl<T> = ComponentType<{ setting: Setting<T>; labelId: string }>;

interface RowPlace {
  page: string;
  order: number;
  detail: string;
  /** 줄을 묶는 작은 제목. 앞줄과 다르면 보인다 */
  section?: string;
  /** 묶음 안에서 하나씩 골라 볼 때의 이름. 같은 이름의 줄이 함께 보인다 */
  tab?: string;
}
/** 설정 하나를 보일 줄. 켜고 끄는 것, 몇 가지 가운데 고르는 것, 숫자, 또는 기능이 직접 그리는 것 */
export interface SettingRow extends RowPlace {
  setting: Setting<boolean> | Setting<string> | Setting<number>;
  /** 고르는 것이면 값마다의 이름 */
  choices?: readonly { value: string; label: string }[];
  range?: SettingRange;
  control?: SettingControl<string>;
}
type RowKind<T> = [T] extends [boolean] ? { choices?: undefined } : [T] extends [number] ? { range: SettingRange } : { choices: readonly { value: T; label: string }[] } | { control: SettingControl<T> };
const rows: SettingRow[] = [];
export function registerSettingRow<T extends boolean | string | number>(setting: Setting<T>, row: RowPlace & RowKind<T>): void {
  // 값의 종류는 위의 타입이 맞춰 준다. 저장할 때 스키마로 한 번 더 본다
  rows.push({ ...row, setting } as unknown as SettingRow);
}
export const getSettingRows = (page: string): readonly SettingRow[] => rows.filter((row) => row.page === page).sort((a, b) => a.order - b.order);

registerSettingPage({ id: 'look', title: '화면', order: 1 });
registerSettingPage({ id: 'documents', title: '문서와 링크', order: 2 });
