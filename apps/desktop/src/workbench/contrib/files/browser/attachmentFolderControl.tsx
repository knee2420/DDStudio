import { Input } from 'design-kit/core/inputs/input';
import { useObservable } from '../../../../base/browser/useObservable';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { ISettingsService, type Setting } from '../../../../platform/settings/common/settings';
import { AttachmentSetting } from '../../../services/files/common/attachments';

/** 첨부 파일을 모아 둘 하위/지정 폴더 이름 입력 칸 */
export function AttachmentFolderControl({ setting, labelId }: { setting: Setting<string>; labelId: string }) {
  const settings = useService(ISettingsService);
  const location = useObservable(settings.observe(AttachmentSetting));
  const value = useObservable(settings.observe(setting));
  const usesFolder = location === 'under' || location === 'folder';

  return (
    <Input
      aria-labelledby={labelId}
      placeholder="attachments"
      disabled={!usesFolder}
      value={value}
      onChange={(event) => settings.set(setting, event.target.value)}
    />
  );
}
