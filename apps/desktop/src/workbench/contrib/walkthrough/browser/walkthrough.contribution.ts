import { z } from 'zod';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ICommandService } from '../../../../platform/commands/common/commands';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { defineSetting, ISettingsService } from '../../../../platform/settings/common/settings';
import { getViews } from '../../../common/views';
import { registerOverlay } from '../../../browser/overlays';
import { IWorkspaceService } from '../../../services/workspace/common/workspace';
import { EXPLORER_VIEW } from '../../files/common/explorer';
import { ILayoutService } from '../../../browser/layout';
import { getWalkthroughs, registerWalkthrough, StartWalkthrough } from '../common/walkthroughs';
import { running, WalkthroughOverlay } from './walkthroughOverlay';

const OfferedSetting = defineSetting({ key: 'walkthrough.offered', title: '처음 안내를 권했는지', schema: z.boolean(), initial: false as boolean });

registerOverlay({ id: 'walkthrough', component: WalkthroughOverlay });
registerAction(StartWalkthrough, { title: '처음 안내', icon: 'help', when: 'workspaceOpen', menus: [{ id: MenuId.AppFile, group: '9_app', order: 3 }] }, (_, input) => running.set(input?.id ?? getWalkthroughs()[0]!.id));

/** 닫혀 있으면 짚을 것이 없다 */
const openRight = (accessor: ServicesAccessor) => {
  const layout = accessor.get(ILayoutService);
  const view = layout.panels.get().rightView ?? getViews('right')[0]?.id;
  if (view) layout.showView(view);
};

registerWalkthrough({
  id: 'first',
  title: '처음 안내',
  order: 1,
  steps: [
    { id: 'files', target: '.app-explorer', title: '내 문서', body: '컴퓨터의 폴더가 그대로 보입니다. 끌어서 옮기고, 오른쪽을 눌러 이름을 바꿉니다.', before: (accessor) => accessor.get(ILayoutService).showView(EXPLORER_VIEW) },
    { id: 'new', target: '.app-explorer > header button', title: '새 문서', body: '이 단추를 눌러 문서를 하나 만들어 보세요.', advance: 'click' },
    { id: 'write', target: '.app-block-editor', title: '쓰기', body: '빈 줄에서 / 를 치면 표와 목록을, [[ 를 치면 다른 문서를 넣습니다. 쓴 글은 저절로 저장됩니다.' },
    { id: 'more', target: '.app-tab-header button[aria-label="더 보기"]', title: '더 보기', body: '읽기 보기, 내보내기, 버전 저장이 여기 있습니다.' },
    { id: 'right', target: '.app-right-tabs', title: '오른쪽 칸', body: '에이전트와의 대화, 댓글, 이어진 문서를 봅니다.', before: openRight },
    { id: 'account', target: '.app-account', title: '계정', body: '로그인하면 요금제에 따라 에이전트와 자료 기능이 열립니다. 로그인하지 않아도 문서는 쓰고 저장할 수 있습니다.' },
  ],
});

/** 처음 폴더를 열었을 때 한 번만 권한다. 저절로 시작하지는 않는다 */
windowContributions.register(
  'walkthrough',
  class {
    constructor(workspaces: IWorkspaceService, settings: ISettingsService, notifications: INotificationService, commands: ICommandService) {
      const offer = () => {
        if (settings.observe(OfferedSetting).get()) return;
        settings.set(OfferedSetting, true);
        notifications.info('처음이신가요?', { detail: '단추를 하나씩 짚어 가며 1분 안에 둘러봅니다', action: { label: '둘러보기', run: () => commands.run(StartWalkthrough) } });
      };
      workspaces.onDidOpen(offer);
    }
  },
  [IWorkspaceService, ISettingsService, INotificationService, ICommandService],
);
