import { Select } from 'design-kit/core/inputs/select';
import { Switch } from 'design-kit/core/inputs/switch';
import { useId } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISettingsService, type Setting } from '../../../../platform/settings/common/settings';
import { ILayoutService } from '../../../browser/layout';
import { getSettingPages, getSettingRows, type SettingRow } from '../../../common/settingPages';

/** 기능들이 등록한 설정을 한곳에서 고친다. 고치면 바로 적용되고 저장된다 */
export function SettingsTab({ tabId, params }: { tabId: string; params: Readonly<Record<string, unknown>> }) {
  const layout = useService(ILayoutService);
  const pages = getSettingPages();
  const page = pages.find(({ id }) => id === params['page']) ?? pages[0]!;
  const Content = page.component;
  return (
    <div className="app-settings">
      <nav aria-label="설정">
        {pages.map(({ id, title }) => <button key={id} type="button" aria-current={id === page.id ? 'page' : undefined} onClick={() => layout.updateTab(tabId, { params: { page: id } })}>{title}</button>)}
      </nav>
      <div className="app-settings-page">
        {Content ? <Content /> : (
          <>
            <h2>{page.title}</h2>
            {getSettingRows(page.id).map((row) => <Row key={row.setting.key} row={row} />)}
          </>
        )}
      </div>
    </div>
  );
}

function Row({ row: { setting, detail, choices } }: { row: SettingRow }) {
  const id = useId();
  return (
    <div className="app-setting">
      <div>
        <b id={id}>{setting.title}</b>
        <p>{detail}</p>
      </div>
      {choices ? <Choice setting={setting as Setting<string>} choices={choices} labelId={id} /> : <OnOff setting={setting as Setting<boolean>} labelId={id} />}
    </div>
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
