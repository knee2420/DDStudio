import type { PaletteItem, PaletteProvider } from 'navigator';
import { createFileOpenProvider } from 'navigator/files';
import { Palette } from 'navigator/react';
import { useMemo } from 'react';
import { useObservable } from '../../../../base/browser/useObservable';
import { ObservableValue } from '../../../../base/common/observable';
import { baseName } from '../../../../base/common/path';
import { getAction, getPaletteActions, MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { keysLabel } from '../../../../platform/keybinding/common/keybinding';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../browser/icons';
import { isMac } from '../../../browser/menuItems';
import { registerOverlay } from '../../../browser/overlays';
import { ShowCommands, ShowFiles } from '../../../browser/showCommands';
import { IEditorService, OpenDocument } from '../../../services/editor/common/editorService';
import { IFileService } from '../../../services/files/common/fileService';

/** null이면 닫힘. 아니면 처음에 넣어 둘 글자 */
const opened = new ObservableValue<string | null>(null);

function QuickAccess() {
  const commands = useService(ICommandService);
  const contextKeys = useService(IContextKeyService);
  const entitlements = useService(IEntitlementService);
  const files = useService(IFileService);
  const notifications = useService(INotificationService);
  const recent = useObservable(useService(IEditorService).recent);
  const query = useObservable(opened);
  const providers = useMemo<PaletteProvider[]>(
    () => [
      createFileOpenProvider(
        { listDir: async (folder = '', options) => (await files.list(folder, options)).map((entry) => ({ path: entry.uri, name: baseName(entry.uri), kind: entry.kind })) },
        { placeholder: '문서 이름으로 열기 · 명령은 >', open: (uri) => void commands.run(OpenDocument, { target: { uri, sourceId: null, anchor: null } }) },
      ),
      {
        prefix: '>',
        placeholder: '명령 찾기',
        getItems: (text) => {
          const wanted = text.trim().toLowerCase();
          return getPaletteActions()
            .filter((action) => contextKeys.matches(action.when) && action.title.toLowerCase().includes(wanted))
            .map((action): PaletteItem => ({ id: action.id, label: action.title, detail: action.feature && !entitlements.has(action.feature) ? '요금제에 없음' : undefined, shortcut: action.keybinding && keysLabel(action.keybinding, isMac) }))
            .sort((a, b) => a.label.localeCompare(b.label));
        },
        run: (item) => void commands.runById(item.id),
      },
    ],
    [commands, contextKeys, entitlements, files],
  );
  return (
    <Palette
      open={query !== null}
      onOpenChange={(open) => !open && opened.set(null)}
      providers={providers}
      initialQuery={query ?? ''}
      recentIds={recent}
      onRunError={(error) => notifications.error(error)}
      renderIcon={(item) => <Icon name={getPaletteActions().some((action) => action.id === item.id) ? (getAction(item.id)?.icon ?? 'command') : 'file'} />}
    />
  );
}
registerOverlay({ id: 'quickAccess', component: QuickAccess });

registerAction(ShowFiles, { title: '문서 이름으로 열기', icon: 'search', keybinding: 'Ctrl+P', when: 'workspaceOpen', menus: [{ id: MenuId.AppFile, group: '1_open', order: 5 }] }, () => opened.set(''));
registerAction(ShowCommands, { title: '명령 찾기', icon: 'command', keybinding: 'Ctrl+Shift+P', menus: [{ id: MenuId.AppView, group: '0_command', order: 1 }, { id: MenuId.Ribbon, group: '1_command', order: 1 }] }, () => opened.set('>'));
