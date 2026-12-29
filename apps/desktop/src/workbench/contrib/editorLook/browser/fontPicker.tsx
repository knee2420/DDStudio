import { Combobox } from 'design-kit/core/inputs/combobox';
import { useState } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { ISettingsService, type Setting } from '../../../../platform/settings/common/settings';

/** 이 컴퓨터에 깔린 글꼴의 이름. 브라우저가 누른 다음에만 알려 주므로 목록을 펼 때 부른다 */
async function installedFonts(): Promise<string[]> {
  const { queryLocalFonts } = window as unknown as { queryLocalFonts(): Promise<{ family: string }[]> };
  return [...new Set((await queryLocalFonts.call(window)).map(({ family }) => family))].sort((a, b) => a.localeCompare(b, 'ko'));
}

/** 글꼴을 찾아 고른다. 비우면 기본 글꼴이다 */
export function FontPicker({ setting, labelId }: { setting: Setting<string>; labelId: string }) {
  const settings = useService(ISettingsService);
  const notifications = useService(INotificationService);
  const value = useObservable(settings.observe(setting));
  const [fonts, setFonts] = useState<readonly string[] | null>(null);
  const load = (open: boolean) => {
    if (open && !fonts) installedFonts().then(setFonts, (error: unknown) => notifications.error(error, '글꼴 목록을 읽지 못했습니다'));
  };
  return (
    <div className="app-font-picker">
      <Combobox.Root items={fonts ?? []} value={value || null} onValueChange={(next: string | null) => settings.set(setting, next ?? '')} onOpenChange={load}>
        <Combobox.InputGroup>
          <Combobox.Input placeholder="기본 글꼴" aria-labelledby={labelId} />
          <Combobox.Trigger aria-label={`${setting.title} 목록 열기`} />
        </Combobox.InputGroup>
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.Empty>{fonts ? '그런 글꼴이 없습니다' : '글꼴을 읽는 중'}</Combobox.Empty>
              <Combobox.List>{(name: string) => <Combobox.Item key={name} value={name}><span style={{ fontFamily: `"${name}"` }}>{name}</span></Combobox.Item>}</Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  );
}
