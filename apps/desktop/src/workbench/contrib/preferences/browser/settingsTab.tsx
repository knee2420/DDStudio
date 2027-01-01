import { IconButton } from 'design-kit/core/inputs/button';
import { NumberField } from 'design-kit/core/inputs/number-field';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Select } from 'design-kit/core/inputs/select';
import { Switch } from 'design-kit/core/inputs/switch';
import { Toggle, ToggleGroup } from 'design-kit/core/inputs/toggle';
import { Suspense, useId, useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { isDevelopment } from '../../../../platform/environment/browser/development';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISettingsService, type Setting } from '../../../../platform/settings/common/settings';
import { Icon } from '../../../browser/icons';
import { ILayoutService } from '../../../browser/layout';
import { getSettingPages, getSettingRows, type SettingRange, type SettingRow } from '../../../common/settingPages';

/** 기능들이 등록한 설정을 한곳에서 고친다. 고치면 바로 적용되고 저장된다 */
export function SettingsTab({ tabId, params }: { tabId: string; params: Readonly<Record<string, unknown>> }) {
  const layout = useService(ILayoutService);
  const pages = getSettingPages().filter(({ isDeveloperOnly }) => !isDeveloperOnly || isDevelopment());
  const page = pages.find(({ id }) => id === params['page']) ?? pages[0]!;
  const Content = page.component;
  const Header = page.header;
  const sections = toSections(getSettingRows(page.id));
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  return (
    <div className="app-settings">
      <nav aria-label="설정">
        {pages.map(({ id, title }) => <Pressable key={id} variant="row" aria-current={id === page.id ? 'page' : undefined} onClick={() => layout.updateTab(tabId, { params: { page: id } })}>{title}</Pressable>)}
      </nav>
      <div className="app-settings-page">
        {Content ? <Suspense fallback={null}><Content /></Suspense> : (
          <>
            <h2>{page.title}</h2>
            {Header && <Header tabs={picked} />}
            {sections.map(({ title, rows }) => {
              const tabs = [...new Set(rows.flatMap(({ tab }) => tab ?? []))];
              const tab = picked[title] ?? tabs[0];
              return (
                <section key={title} aria-label={title || undefined}>
                  {title && <h3>{title}</h3>}
                  {tabs.length > 0 && (
                    <ToggleGroup className="app-setting-tabs" aria-label={`${title} 고르기`} value={[tab!]} onValueChange={([next]) => next && setPicked({ ...picked, [title]: String(next) })}>
                      {tabs.map((name) => <Toggle key={name} value={name}>{name}</Toggle>)}
                    </ToggleGroup>
                  )}
                  {rows.filter((row) => !row.tab || row.tab === tab).map((row) => <Row key={row.setting.key} row={row} />)}
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

/** 이어진 같은 묶음끼리 모은다 */
function toSections(rows: readonly SettingRow[]): { title: string; rows: SettingRow[] }[] {
  const sections: { title: string; rows: SettingRow[] }[] = [];
  for (const row of rows) {
    const title = row.section ?? '';
    if (sections.at(-1)?.title === title) sections.at(-1)!.rows.push(row);
    else sections.push({ title, rows: [row] });
  }
  return sections;
}

function Row({ row: { setting, detail, choices, range, control: Control } }: { row: SettingRow }) {
  const id = useId();
  const input = Control ? <Control setting={setting as Setting<string>} labelId={id} />
    : range ? <Amount setting={setting as Setting<number>} range={range} labelId={id} />
    : choices ? <Choice setting={setting as Setting<string>} choices={choices} labelId={id} />
    : <OnOff setting={setting as Setting<boolean>} labelId={id} />;
  return (
    <div className="app-setting">
      <div>
        <b id={id}>{setting.title}</b>
        <p>{detail}</p>
      </div>
      {Control || range ? <div className="app-setting-value"><Reset setting={setting as Setting<unknown>} />{input}</div> : input}
    </div>
  );
}

/** 처음 값과 다를 때만 보인다 */
function Reset({ setting }: { setting: Setting<unknown> }) {
  const settings = useService(ISettingsService);
  const value = useObservable(settings.observe(setting));
  if (value === setting.initial) return null;
  return <IconButton size="xs" title="처음 값으로" label={`${setting.title} 처음 값으로`} onClick={() => settings.set(setting, setting.initial)}><Icon name="reopen" size={14} /></IconButton>;
}

function Amount({ setting, range: { min, max, step, unit }, labelId }: { setting: Setting<number>; range: SettingRange; labelId: string }) {
  const settings = useService(ISettingsService);
  const value = useObservable(settings.observe(setting));
  const change = (next: number | null) => {
    // 적는 도중의 값(16을 적으려고 친 1)은 범위를 벗어난다. 0.1씩 더하면 생기는 꼬리도 뗀다
    const read = setting.schema.safeParse(next === null ? null : Number(next.toFixed(3)));
    if (read.success) settings.set(setting, read.data);
  };
  return (
    <NumberField value={value} min={min} max={max} step={step} onValueChange={change}>
      <NumberField.Group>
        <NumberField.Decrement aria-label={`${setting.title} 줄이기`} />
        <NumberField.Input aria-labelledby={labelId} />
        <span className="app-setting-unit">{unit}</span>
        <NumberField.Increment aria-label={`${setting.title} 늘리기`} />
      </NumberField.Group>
    </NumberField>
  );
}

function OnOff({ setting, labelId }: { setting: Setting<boolean>; labelId: string }) {
  const settings = useService(ISettingsService);
  const value = useObservable(settings.observe(setting));
  return <Switch aria-labelledby={labelId} checked={value} onCheckedChange={(next) => settings.set(setting, next)} />;
}

function Choice({ setting, choices, labelId }: { setting: Setting<string>; choices: NonNullable<SettingRow['choices']>; labelId: string }) {
  const settings = useService(ISettingsService);
  const value = useObservable(settings.observe(setting));
  return (
    <Select value={value} items={[...choices]} onValueChange={(next) => next !== null && settings.set(setting, String(next))}>
      <Select.Trigger aria-labelledby={labelId}><Select.Value /></Select.Trigger>
      <Select.Portal>
        <Select.Positioner>
          <Select.Popup><Select.List>{choices.map((choice) => <Select.Item key={choice.value} value={choice.value}>{choice.label}</Select.Item>)}</Select.List></Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select>
  );
}
